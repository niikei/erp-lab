"""Build the public workbench with the same Rust posting engine as the native CLI."""

import base64
import csv
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

from academy import bundle, content_hash
from code_desk_data import ASSET, reference_script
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
        # The independent exam runtime is loaded only after requesting a grade.
    sections.extend(
        [
            "Pyodide 314.0.8 — https://github.com/pyodide/pyodide/tree/314.0.8",
            (ROOT / "licenses/Pyodide-MPL-2.0.txt").read_text(),
            "CPython 3.14.2 — https://github.com/python/cpython/tree/v3.14.2",
            (ROOT / "licenses/CPython-3.14.2.txt").read_text(),
        ]
    )
    (out / "third-party.txt").write_text("\n\n".join(sections))


def stage_exam(out):
    version = "314.0.8"
    archive = TOOLCACHE / f"pyodide-core-{version}.tar.bz2"
    digest = "ff3e5f9d9bc8e98ff30b99515535fc24d375994f47a978c61975d653e162ca37"
    TOOLCACHE.mkdir(parents=True, exist_ok=True)
    if (
        not archive.exists()
        or hashlib.sha256(archive.read_bytes()).hexdigest() != digest
    ):
        url = f"https://github.com/pyodide/pyodide/releases/download/{version}/{archive.name}"
        with urllib.request.urlopen(url, timeout=120) as reply:
            data = reply.read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("unexpected Pyodide core release digest")
        archive.write_bytes(data)
    directory = out / "python"
    directory.mkdir(exist_ok=True)
    with tarfile.open(archive, "r:bz2") as bundle:
        for name in [
            "pyodide.mjs",
            "pyodide.asm.mjs",
            "pyodide.asm.wasm",
            "pyodide-lock.json",
            "python_stdlib.zip",
        ]:
            with (
                bundle.extractfile("pyodide/" + name) as src,
                (directory / name).open("wb") as dest,
            ):
                shutil.copyfileobj(src, dest)
    for name in ["CPython-3.14.2.txt", "Pyodide-MPL-2.0.txt"]:
        shutil.copyfile(ROOT / "licenses" / name, directory / name)
    for name in ["grade.py", "starter.erp", "year_end.py", "browser_adapter.py"]:
        shutil.copyfile(ROOT / "exam" / name, out / name)
    shutil.copyfile(ROOT / "browser/grade-worker.js", out / "grade-worker.js")


def case_catalog():
    cases = {}
    for key, title in TITLES.items():
        fixtures = [*PREREQUISITES.get(key, []), key]
        cases[key] = {
            "title": title,
            "events": "\n".join((CASES / (f + ".erp")).read_text() for f in fixtures),
        }
    cases["monthly-exam"] = {
        "title": "月次実技試験・9月の引継帳簿",
        "events": (ROOT / "exam/starter.erp").read_text(),
    }
    with (ROOT / "exam/evidence.csv").open(encoding="utf-8", newline="") as source:
        cases["monthly-exam"]["evidence"] = list(csv.DictReader(source))
    sys.path.insert(0, str(ROOT / "exam"))
    from year_end import Case

    initial = Case.generate(17821)
    cases[f"year-end-{initial.seed}"] = initial.worksheet()
    cases["empty"] = {"title": "空の帳簿から始める", "events": ""}
    return cases


def publish_desk(site, name):
    source = ROOT / "browser" / name
    out = site / name
    if name == "code-desk" and ASSET.read_text() != reference_script():
        raise ValueError(
            "Refresh the quiz dictionary with python3 scripts/code_desk_data.py"
        )
    shutil.copytree(source, out, dirs_exist_ok=True)
    html = (source / "index.html").read_text()
    style = (source / "desk.css").read_text()
    includes = re.compile(r'<script src="([./\w-]+\.js)" defer></script>')
    script = "\n".join((source / name).read_text() for name in includes.findall(html))
    if "</script" in script.lower() or "</style" in style.lower():
        raise ValueError("embedded game asset contains a closing tag")
    policy = (
        f"default-src 'none'; script-src 'sha256-{content_hash(script)}'; "
        f"style-src 'sha256-{content_hash(style)}'; connect-src 'none'; "
        "base-uri 'none'; form-action 'none'; object-src 'none'"
    )
    if name == "code-desk":

        def embed_clip(match):
            clip = (source / match[1]).read_bytes()
            return (
                'href="data:audio/mpeg;base64,' + base64.b64encode(clip).decode() + '"'
            )

        html = re.sub(r'href="(german/[a-z]+\.mp3)"', embed_clip, html)
        policy += "; media-src data:"
    html = html.replace(
        '<link rel="stylesheet" href="desk.css">',
        f'<meta http-equiv="Content-Security-Policy" content="{policy}"><style>{style}</style>',
    )
    html = includes.sub("", html)
    html = html.replace("</body>", f"<script>{script}</script></body>")
    (out / "index.html").write_text(
        html.replace("../../play/academy.html", "../play/academy.html").replace(
            "../../output/reference.html", "../reference.html"
        )
    )


def publish_home(site):
    source = ROOT / "browser/home"
    for name in ("index.html", "home.css", "legacy.js", "workshop.jpg"):
        shutil.copyfile(source / name, site / name)
    shutil.copyfile(ROOT / "output/reference.html", site / "reference.html")
    reader = site / "book"
    reader.mkdir(exist_ok=True)
    html = reader / "index.html"
    subprocess.run(
        [
            "typst",
            "compile",
            "--features",
            "html",
            "--root",
            ROOT,
            "--font-path",
            TARGET / "book-fonts",
            "--ignore-system-fonts",
            ROOT / "book/web.typ",
            html,
        ],
        check=True,
    )
    content = html.read_text().replace(
        "</head>", '<link rel="stylesheet" href="reader.css"></head>'
    )
    # A scrollable HTML parent keeps wide MathML accessible on small screens.
    content = re.sub(r"<math(?=[ >])", '<span class="equation"><math', content)
    html.write_text(content.replace("</math>", "</math></span>"))
    shutil.copyfile(source / "reader.css", reader / "reader.css")


def main():
    site = TARGET / "reading"
    out = site / "lab"
    out.mkdir(parents=True, exist_ok=True)
    build(out)
    notices(out)
    stage_exam(out)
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
        .replace('href="/"', 'href="../"')
        .replace('href="/reference.html"', 'href="../reference.html"')
        .replace('href="/pdf/erp-lab.pdf"', 'href="../book/"')
        .replace('href="/pdf/', 'href="../pdf/')
        .replace('href="/style.css"', 'href="./style.css"')
        .replace('src="/ui.js"', 'src="./ui.js"')
    )
    # The page loads modules, styles, the exercise catalog and two local workers.
    # The Rust engine and Python grader run in those external workers.
    policy = (
        "default-src 'none'; script-src 'self'; style-src 'self'; "
        "worker-src 'self'; connect-src 'self'; base-uri 'none'; "
        "form-action 'none'; object-src 'none'"
    )
    html = html.replace(
        "<title>",
        f'<meta http-equiv="Content-Security-Policy" content="{policy}">\n<title>',
    ).replace("</head>", '<link rel="stylesheet" href="./lab.css"></head>')
    controls = """<section class="exercise-bar" aria-label="演習帳簿">
      <label>演習帳簿<select id="exercise" aria-label="演習帳簿"></select></label>
      <label class="open-file">SQLite 帳簿を開く<input type="file" id="import-ledger" accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3"></label>
      <button type="button" id="export-ledger">SQLite 帳簿を保存</button>
      <span>転記はこのブラウザに保存されます。</span></section>
      <section id="exam-marking" hidden><button type="button" id="grade-exam">月次試験を採点</button><button type="button" id="new-year-exam" hidden>別の年度決算に挑戦</button>
      <label id="imported-exam-seed" hidden>年度決算の演習番号（空欄は月次試験）<input id="exam-seed" type="number" min="1" max="2147483647"></label>
      <div id="exam-marks" role="status" aria-live="polite"></div></section>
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
    shutil.copytree(ROOT / "book/figures", site / "figures", dirs_exist_ok=True)
    for name in ["night-desk", "code-desk"]:
        publish_desk(site, name)
    bundle(out, site / "play/academy.html")
    (site / "pdf").mkdir(exist_ok=True)
    publish_home(site)
    shutil.copyfile(ROOT / "output/pdf/erp-lab.pdf", site / "pdf/erp-lab.pdf")
    print(f"Browser workbench and reading edition ready in {site}")


if __name__ == "__main__":
    main()
