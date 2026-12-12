"""Build the textbook using the same executable and cases the reader uses."""

import base64
import csv
from datetime import date, timedelta
import hashlib
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "target"
FONTS = {
    "NotoSerifCJKjp-Regular.otf": (
        "9b0f1436e455d902de067a2501422e5dc71ad16b/Serif/OTF/Japanese",
        "d9854c7a8ef170b5a7932558856fd64eb8de0b007cd823fed6f9f514ad2803d3",
    ),
    "NotoSansCJKjp-Bold.otf": (
        "523d033d6cb47f4a80c58a35753646f5c3608a78/Sans/OTF/Japanese",
        "e53dcb0dcb2922e45d01aae1ebd2f382bb81d4229b18b6b883bd170678af1f76",
    ),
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


def payment_figures(binary, directory):
    def case_db(name, *fixtures):
        database = directory / (name + ".db")
        run(binary, "init", database)
        for fixture in fixtures:
            run(binary, "run", database, f"cases/{fixture}.erp")
        return database

    matching = case_db("matching", "month-one", "wrong-clearing", "reset-clearing")
    with sqlite3.connect(matching) as connection:
        connection.row_factory = sqlite3.Row
        vertices = [
            dict(row)
            for row in connection.execute(
                "SELECT doc, amount FROM items WHERE party='BIRCH' ORDER BY doc"
            )
        ]
        edges = [
            dict(row)
            for row in connection.execute(
                """SELECT d.day, c.clearing, c.item FROM cleared_items c
               JOIN documents d ON d.id=c.clearing JOIN items i ON i.doc=c.item
               WHERE i.party='BIRCH' ORDER BY d.seq, c.item"""
            )
        ]
    dates = case_db("dates", "payment-dates")
    with sqlite3.connect(dates) as connection:
        docs = dict(connection.execute("SELECT day,id FROM documents ORDER BY seq"))
    series = []
    for offset in range(7):
        day = (date(2026, 5, 31) + timedelta(days=offset)).isoformat()

        def rows(report):
            return csv.DictReader(
                io.StringIO(run(binary, "report", dates, day, report)), delimiter="\t"
            )

        balances = {r["account"]: int(r["as_of_JPY"]) for r in rows("balance")}
        positive = sum(
            int(r["amount"])
            for r in rows("open")
            if r["party"] == "AO" and int(r["amount"]) > 0
        )
        series.append(
            dict(
                day=day,
                event=docs.get(day, ""),
                cash=balances["Bank"],
                net=balances["Trade receivables"],
                debit_open=positive,
            )
        )
    candidates_db = case_db("candidates", "cash-matching")
    candidates = list(
        csv.DictReader(
            io.StringIO(
                run(binary, "report", candidates_db, "2026-08-03", "cash-matches")
            ),
            delimiter="\t",
        )
    )
    return dict(vertices=vertices, edges=edges, series=series, candidates=candidates)


def snapshots():
    binary = TARGET / "debug" / "erp"
    with tempfile.TemporaryDirectory() as directory:
        db = Path(directory) / "textbook.db"
        run(binary, "init", db)
        run(binary, "run", db, "cases/month-one.erp")

        def report(day, name):
            tsv = run(binary, "report", db, day, name)
            return list(csv.DictReader(io.StringIO(tsv), delimiter="\t"))

        april = {
            name: report("2026-04-30", name)
            for name in (
                "trial",
                "balance",
                "income",
                "open",
                "stock",
                "orders",
                "grir",
                "audit",
            )
        }
        run(binary, "run", db, "cases/month-two.erp")
        if april != {name: report("2026-04-30", name) for name in april}:
            raise ValueError("historical statements changed after May")
        return {
            "april": april,
            "payment_figures": payment_figures(binary, Path(directory)),
            "may": {
                name: report("2026-05-31", name)
                for name in ("balance", "income", "open", "audit")
            },
        }


def main():
    run("cargo", "build", "--locked", "--bin", "erp", "--target-dir", TARGET)
    (TARGET / "book-data.json").write_text(json.dumps(snapshots(), indent=2) + "\n")
    out = ROOT / "output" / "pdf"
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as staging:
        result = Path(staging) / "erp-lab.pdf"
        options = [
            "--root",
            ROOT,
            "--font-path",
            fonts(),
            "--ignore-system-fonts",
            "--creation-timestamp",
            "1795993200",
        ]
        source = ROOT / "book/main.typ"
        subprocess.run(
            ["typst", "compile", *options, source, result], cwd=ROOT, check=True
        )
        pages = json.loads(
            run(
                "typst",
                "eval",
                *options,
                "--in",
                source,
                "query(<reference-pages>).first().value",
            )
        )
        vocabulary = json.loads((ROOT / "book/terms.json").read_text(encoding="utf8"))
        (TARGET / "book-pages.json").write_text(json.dumps(pages))
        vocabulary["pages"] = pages
        expected = {f"glossary-{t['key']}" for t in vocabulary["terms"]}
        expected.update(f"case-{c['key']}" for c in vocabulary["cases"])
        expected.update(f"app-{a['key']}" for a in vocabulary["apps"])
        expected.update(f"dialogue-{d['key']}" for d in vocabulary["dialogues"])
        if set(pages) != expected:
            raise ValueError("missing PDF destinations in dictionary")
        payload = json.dumps(vocabulary, ensure_ascii=False, separators=(",", ":"))
        template = (ROOT / "book/reference.html").read_text(encoding="utf8")
        script = "\n".join(
            (ROOT / "book" / name).read_text(encoding="utf8")
            for name in ("dictionary-search.js", "reference.js")
        )
        style = (ROOT / "book/reference.css").read_text(encoding="utf8")
        for marker, content, hash_marker in [
            ("__REFERENCE_SCRIPT__", script, "__SCRIPT_HASH__"),
            ("__REFERENCE_STYLES__", style, "__STYLE_HASH__"),
        ]:
            digest = base64.b64encode(
                hashlib.sha256(content.encode()).digest()
            ).decode()
            template = template.replace(marker, content).replace(hash_marker, digest)
        html = Path(staging) / "reference.html"
        html.write_text(
            template.replace("__CORPUS__", payload.replace("<", r"\u003c")),
            encoding="utf8",
        )
        os.replace(result, out / result.name)
        os.replace(html, ROOT / "output" / html.name)


if __name__ == "__main__":
    main()
