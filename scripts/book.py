"""Build the textbook using the same executable and cases the reader uses."""
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "target"
FONTS = {
    "NotoSerifCJKjp-Regular.otf": (
        "9b0f1436e455d902de067a2501422e5dc71ad16b/Serif/OTF/Japanese",
        "d9854c7a8ef170b5a7932558856fd64eb8de0b007cd823fed6f9f514ad2803d3"),
    "NotoSansCJKjp-Bold.otf": (
        "523d033d6cb47f4a80c58a35753646f5c3608a78/Sans/OTF/Japanese",
        "e53dcb0dcb2922e45d01aae1ebd2f382bb81d4229b18b6b883bd170678af1f76"),
}


def fonts():
    directory = TARGET / "book-fonts"
    directory.mkdir(parents=True, exist_ok=True)
    for name, (source, digest) in FONTS.items():
        path = directory / name
        if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
            continue
        url = f"https://raw.githubusercontent.com/notofonts/noto-cjk/{source}/{name}"
        with urllib.request.urlopen(url, timeout=90) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"unexpected font digest for {name}")
        path.write_bytes(data)
    return directory


def run(*cmd):
    return subprocess.check_output(cmd, cwd=ROOT, text=True)


def snapshots():
    binary = TARGET / "debug" / "erp"
    with tempfile.TemporaryDirectory() as directory:
        db = Path(directory) / "textbook.db"
        run(binary, "init", db)
        run(binary, "run", db, "cases/month-one.erp")

        def report(day, name):
            tsv = run(binary, "report", db, day, name)
            return list(csv.DictReader(io.StringIO(tsv), delimiter="\t"))

        april = {name: report("2026-04-30", name) for name in
                 ("trial", "balance", "income", "open", "stock", "orders", "grir", "audit")}
        run(binary, "run", db, "cases/month-two.erp")
        if april != {name: report("2026-04-30", name) for name in april}:
            raise ValueError("historical statements changed after May")
        return {"april": april, "may": {name: report("2026-05-31", name)
                                       for name in ("balance", "income", "open", "audit")}}


def main():
    run("cargo", "build", "--locked", "--bin", "erp", "--target-dir", TARGET)
    (TARGET / "book-data.json").write_text(json.dumps(snapshots(), indent=2) + "\n")
    out = ROOT / "output" / "pdf"
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as staging:
        result = Path(staging) / "erp-lab.pdf"
        subprocess.run(["typst", "compile", "--root", ROOT, "--font-path", fonts(),
                        "--ignore-system-fonts", "--creation-timestamp", "1795993200",
                        ROOT / "book/main.typ", result], cwd=ROOT, check=True)
        os.replace(result, out / result.name)


if __name__ == "__main__":
    main()
