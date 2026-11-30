"""Build the public workbench with the same Rust posting engine as the native CLI."""

import csv
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import tempfile
import urllib.request

from case import CASES, PREREQUISITES, ROOT, TITLES

TARGET = ROOT / "target"
TOOLCACHE = TARGET / "browser-tools"
BINDGEN = "0.2.130"
BINDGEN_HASH = {
    ("Darwin", "arm64"): (
        "aarch64-apple-darwin",
        "b90ddb9357f584b1af897d58ad77e4cce2b48fc17e2a967bc249a87f72809444",
    ),
    ("Darwin", "x86_64"): (
        "x86_64-apple-darwin",
        "eb209c115b7cb95832423c1aa3f4d06d6c53f63ef74fc4b6fb79ef0b2eea5f10",
    ),
    ("Linux", "x86_64"): (
        "x86_64-unknown-linux-musl",
        "9687f3bb551b9f66f37ed32a40d7913a00f7962db653054e56857bc306c3227f",
    ),
    ("Linux", "aarch64"): (
        "aarch64-unknown-linux-musl",
        "99ffc93ce80081b91632e2b539b782821a8f3439ab0fddc645287462b2f55d3d",
    ),
}
SDK_HASH = {
    "arm64": "9c59398106b417f8f14913380fdf0097a8cc0ff4af9eb3ce0065a859e88d49e9",
    "x86_64": "87d27fa8adc68dee59bfbf2e22a6d34ef717c34d6bf1d8af2a56fc929d9ce0eb",
}


def release_tool(repo, tag, package, digest, executable):
    path = TOOLCACHE / package / executable
    if path.is_file():
        return str(path)
    TOOLCACHE.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=TOOLCACHE) as temp:
        archive = Path(temp) / "release.tar.gz"
        url = f"https://github.com/{repo}/releases/download/{tag}/{package}.tar.gz"
        with (
            urllib.request.urlopen(url, timeout=120) as source,
            archive.open("wb") as output,
        ):
            shutil.copyfileobj(source, output)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
            raise ValueError(f"unexpected release digest for {package}")
        subprocess.run(["tar", "-xzf", archive, "-C", temp], check=True)
        os.rename(Path(temp) / package, TOOLCACHE / package)
    return str(path)


def build(out):
    system = (platform.system(), platform.machine())
    compiler = os.environ.get("CC_wasm32_unknown_unknown") or shutil.which("clang")
    env = os.environ.copy()
    if not compiler or "wasm32" not in subprocess.check_output(
        [compiler, "--print-targets"], text=True
    ):
        if system[0] != "Darwin" or system[1] not in SDK_HASH:
            raise RuntimeError(
                "select a WebAssembly-capable clang with CC_wasm32_unknown_unknown"
            )
        arch = system[1]
        compiler = release_tool(
            "WebAssembly/wasi-sdk",
            "wasi-sdk-34",
            f"wasi-sdk-34.0-{arch}-macos",
            SDK_HASH[arch],
            "bin/clang",
        )
    env["CC_wasm32_unknown_unknown"] = compiler
    ar = Path(compiler).parent / "llvm-ar"
    if ar.exists():
        env["AR_wasm32_unknown_unknown"] = str(ar)
    cli = os.environ.get("WASM_BINDGEN") or shutil.which("wasm-bindgen")
    if (
        not cli
        or subprocess.check_output([cli, "--version"], text=True).strip()
        != f"wasm-bindgen {BINDGEN}"
    ):
        host, digest = BINDGEN_HASH[system]
        cli = release_tool(
            "wasm-bindgen/wasm-bindgen",
            BINDGEN,
            f"wasm-bindgen-{BINDGEN}-{host}",
            digest,
            "wasm-bindgen",
        )
    subprocess.run(
        ["rustup", "target", "add", "wasm32-unknown-unknown"], cwd=ROOT, check=True
    )
    subprocess.run(
        [
            "cargo",
            "build",
            "--locked",
            "--release",
            "--target",
            "wasm32-unknown-unknown",
            "--lib",
        ],
        cwd=ROOT,
        env=env,
        check=True,
    )
    binary = TARGET / "wasm32-unknown-unknown/release/fi_ledger_lab.wasm"
    subprocess.run(
        [cli, binary, "--out-dir", out, "--target", "web", "--no-typescript"],
        check=True,
    )


def notices(out):
    metadata = json.loads(
        subprocess.check_output(
            [
                "cargo",
                "metadata",
                "--locked",
                "--format-version",
                "1",
                "--filter-platform",
                "wasm32-unknown-unknown",
            ],
            cwd=ROOT,
        )
    )
    packages = {p["name"]: p for p in metadata["packages"] if p["source"]}
    sections = []
    for name, pkg in sorted(packages.items()):
        directory = Path(pkg["manifest_path"]).parent
        files = sorted(p for p in directory.glob("LICENSE*") if p.is_file())
        # The published VFS crate shares the MIT notice of its parent workspace.
        if name == "rsqlite-vfs" and not files:
            files = [
                Path(packages["sqlite-wasm-rs"]["manifest_path"]).parent / "LICENSE"
            ]
        if not files:
            raise ValueError(f"missing packaged license for {name}")
        sections.append(
            f"{name} {pkg['version']}  ({pkg['license']})"
            + "\n"
            + (pkg["repository"] or "")
            + "\n"
            + "\n".join(p.read_text() for p in files)
        )
    (out / "third-party.txt").write_text("\n\n".join(sections))


def case_catalog():
    cases = {}
    for key, title in TITLES.items():
        fixtures = [*PREREQUISITES.get(key, []), key]
        cases[key] = {
            "title": title,
            "events": "\n".join((CASES / (f + ".erp")).read_text() for f in fixtures),
        }
    cases["monthly-exam"] = {
        "title": "月次実技試験・九月の引継帳簿",
        "events": (ROOT / "exam/starter.erp").read_text(),
    }
    with (ROOT / "exam/evidence.csv").open(encoding="utf-8", newline="") as source:
        cases["monthly-exam"]["evidence"] = list(csv.DictReader(source))
    cases["empty"] = {"title": "空の帳簿から始める", "events": ""}
    return cases


def main():
    site = TARGET / "reading"
    out = site / "lab"
    out.mkdir(parents=True, exist_ok=True)
    build(out)
    notices(out)
    for source in [
        ROOT / "ui/ui.js",
        ROOT / "ui/style.css",
        ROOT / "browser/worker.js",
        ROOT / "browser/transport.js",
        ROOT / "browser/lab.css",
    ]:
        shutil.copyfile(source, out / source.name)
    html = (
        (ROOT / "ui/index.html")
        .read_text()
        .replace('href="/"', 'href="./"')
        .replace('href="/reference.html"', 'href="../"')
        .replace('href="/pdf/', 'href="../pdf/')
        .replace('href="/style.css"', 'href="./style.css"')
        .replace('src="/ui.js"', 'src="./ui.js"')
    )
    html = html.replace("</head>", '<link rel="stylesheet" href="./lab.css"></head>')
    controls = """<section class="exercise-bar" aria-label="演習帳簿">
      <label>演習帳簿<select id="exercise" aria-label="演習帳簿"></select></label>
      <label class="open-file">SQLite 帳簿を開く<input type="file" id="import-ledger" accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3"></label>
      <button type="button" id="export-ledger">SQLite 帳簿を保存</button>
      <span>転記はこのブラウザに保存されます。</span></section>
      <details id="exam-evidence" hidden><summary>月次試験の証憑綴り（9件）</summary><dl></dl></details>"""
    (out / "index.html").write_text(
        html.replace('<div class="layout">', controls + '<div class="layout">').replace(
            "</body>",
            '<footer><a href="./third-party.txt">使用ライブラリ</a></footer></body>',
        )
    )
    (out / "cases.json").write_text(
        json.dumps(case_catalog(), ensure_ascii=False, separators=(",", ":"))
    )
    (site / "pdf").mkdir(exist_ok=True)
    shutil.copyfile(ROOT / "output/reference.html", site / "index.html")
    shutil.copyfile(ROOT / "output/pdf/erp-lab.pdf", site / "pdf/erp-lab.pdf")
    print(f"Browser workbench and reading edition ready in {site}")


if __name__ == "__main__":
    main()
