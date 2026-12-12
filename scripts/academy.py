"""Build the self-contained keyboard course with the same Rust/SQLite engine as the lab."""

import base64
import hashlib
import csv
import json
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import sys
from pathlib import Path

from case import CASES, PREREQUISITES, ROOT, TITLES

SOURCE = ROOT / "browser/academy"
sys.path.insert(0, str(ROOT / "exam"))
from year_end import Case  # noqa: E402


def content_hash(content):
    return base64.b64encode(hashlib.sha256(content.encode()).digest()).decode()


def events(path):
    return [
        line
        for line in path.read_text().splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]


def syllabus():
    blocks = {}
    for line in (SOURCE / "seminars.txt").read_text().splitlines():
        if line.startswith("["):
            key = line[1:-1]
            blocks[key] = []
        elif line.strip():
            question, answer, explanation = line.split("|")
            blocks[key].append(
                dict(question=question, answer=answer, explanation=explanation)
            )
    # Bind each assessed ticket to the actual section order, including nested files.
    keys = set()

    def visit(key):
        if key in keys:
            return
        keys.add(key)
        for child in re.findall(
            r'^#include "([\w-]+)\.typ"', (ROOT / f"book/{key}.typ").read_text(), re.M
        ):
            visit(child)

    visit("main")
    assert keys == set(blocks) | {
        "main",
        "chapters",
        "reading",
        "glossary",
        "dialogues",
    }, keys ^ set(blocks)
    lessons = {}
    for key, cards in blocks.items():
        headings = re.findall(
            r"^(=+) (.+?)(?: <[^>]+>)?$", (ROOT / f"book/{key}.typ").read_text(), re.M
        )
        names = [
            t
            for depth, t in headings
            if len(depth) > 1 or key == "casebook" or len(headings) == 1
        ]
        assert len(names) == len(cards), (key, len(names), len(cards))
        for card, name in zip(cards, names):
            card["section"] = name
        lessons[key] = dict(title=headings[0][1], cards=cards)
    return lessons


def field_library(lessons):
    pdf = ROOT / "output/pdf/erp-lab.pdf"
    pages = subprocess.check_output(
        ["pdftotext", "-layout", "-enc", "UTF-8", str(pdf), "-"], text=True
    ).split("\f")
    with tempfile.TemporaryDirectory() as temp:
        xml = Path(temp) / "book.xml"
        subprocess.run(
            ["pdftohtml", "-xml", "-i", "-hidden", "-q", str(pdf), str(xml)], check=True
        )
        toc = {
            re.sub(r"^\d+(?:\.\d+)* ", "", "".join(i.itertext())).replace(" ", ""): int(
                i.attrib["page"]
            )
            for i in ET.parse(xml).findall(".//outline/item")
        }
    for lesson in lessons.values():
        for c in lesson["cards"]:
            title = c["section"].replace(" ", "")
            c["page"] = toc[title]
    return [p.strip() for p in pages if p.strip()]


def expression_worker():
    project = ROOT / "browser/expression-runtime"
    output = ROOT / "target/expression-worker.js"
    lock = project / "package-lock.json"
    installed = project / "node_modules/.erp-lab-lock"
    fingerprint = hashlib.sha256(lock.read_bytes()).hexdigest()
    if not installed.exists() or installed.read_text() != fingerprint:
        subprocess.run(
            ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
            cwd=project,
            check=True,
        )
        installed.write_text(fingerprint)
    subprocess.run(
        [
            project / "node_modules/.bin/esbuild",
            "worker.js",
            "--bundle",
            "--platform=browser",
            "--format=iife",
            "--minify",
            "--log-level=warning",
            f"--outfile={output}",
        ],
        cwd=project,
        check=True,
    )
    packages = [
        "quickjs-emscripten-core",
        "@jitl/quickjs-singlefile-browser-release-sync",
    ]
    notices = "\n\n".join(
        name + "\n" + (project / "node_modules" / name / "LICENSE").read_text()
        for name in packages
    )
    return base64.b64encode(output.read_bytes()).decode(), notices


def bundle(runtime, output):
    # Use the same entries and exact Typst page destinations as the reading edition.
    reference = (ROOT / "output/reference.html").read_text(encoding="utf8")
    corpus = reference.split('<script type="application/json" id="corpus">', 1)[1]
    lex = json.loads(corpus.split("</script>", 1)[0])
    cases = {}
    for key, title in TITLES.items():
        cases[key] = dict(
            title=title,
            starter=[
                e
                for src in PREREQUISITES.get(key, [])
                for e in events(CASES / f"{src}.erp")
            ],
            events=events(CASES / f"{key}.erp"),
        )
    for line in (SOURCE / "dispatch.txt").read_text().splitlines():
        key, date, name, question, answer, reason = line.split("|")
        cases[key]["dispatch"] = dict(
            date=date, report=name, question=question, answer=answer, reason=reason
        )
    assert all("dispatch" in case for case in cases.values())
    with (ROOT / "exam/evidence.csv").open() as f:
        monthly = dict(
            title="月次決算",
            starter=events(ROOT / "exam/starter.erp"),
            events=events(ROOT / "exam/answers/solution.erp"),
            evidence=list(csv.DictReader(f)),
        )
    annual = []
    for seed in (43, 17821, 78261, 917):
        c = Case.generate(seed)
        annual.append(
            dict(
                title=f"年度決算・{seed}",
                starter=c.starter(),
                events=c.solution(),
                evidence=c.evidence_rows(),
            )
        )
    data = dict(
        seminars=syllabus(),
        dictionary=lex,
        cases=cases,
        cash_forecast=events(CASES / "treasury" / "cash-forecast.erp"),
        bank_balances=[
            {
                "day": day,
                "xml": (
                    CASES / "treasury" / "bank-balances" / f"{seq}.xml"
                ).read_text(),
            }
            for seq, day in [
                (103, "2026-11-01"),
                (104, "2026-11-02"),
                (105, "2026-11-04"),
            ]
        ],
        pool_interest={
            company: events(CASES / "treasury" / f"interest-{company}.erp")
            for company in ("plant", "hq")
        },
        pool_return={
            company: events(CASES / "treasury" / f"return-{company}.erp")
            for company in ("plant", "hq")
        },
        sweep_statements={
            code: (CASES / "treasury" / f"sweep-{code}.xml").read_text()
            for code in ("L001", "H001")
        },
        transfer_statements={
            code: (CASES / "treasury" / f"transfer-{code}.xml").read_text()
            for code in ("H001", "L001")
        },
        monthly=monthly,
        annual=annual,
        xml={
            k: (CASES / (k + ".xml")).read_text() for k in ("bank-opening", "bank-day")
        },
    )
    data["pages"] = field_library(data["seminars"])
    template = (
        (SOURCE / "index.html")
        .read_text()
        .replace(
            "@@ARCHITECTURE@@", (ROOT / "book/figures/sap-architecture.svg").read_text()
        )
        .replace(
            "@@LANDSCAPE@@",
            (ROOT / "book/figures/sap-hybrid-landscape.svg").read_text(),
        )
        .replace(
            "@@DICTIONARYINDEX@@", (ROOT / "book/dictionary-search.js").read_text()
        )
    )
    for marker, file in [
        ("STYLE", "course.css"),
        ("OPS", "operations.js"),
        ("RECORDORIGIN", "../record-origin.js"),
        ("LAB", "lab.js"),
        ("APP", "course.js"),
        ("COMPOSITION", "../composition.js"),
        ("SOUND", "../sound.js"),
        ("HANDBOOK", "handbook.js"),
        ("STORAGE", "storage.js"),
        ("WORKBENCH", "workbench.js"),
        ("GLOSSARY", "glossary.js"),
        ("COMPANY", "company.js"),
        ("POOLREGISTER", "pool-register.js"),
        ("TRANSFERS", "transfer-requests.js"),
        ("TRANSFERPAYMENTS", "transfer-payments.js"),
        ("GUIDEDWORK", "guided-work.js"),
        ("PROPOSAL", "cash-proposal.js"),
        ("CASHFORECAST", "cash-forecast.js"),
        ("JOBMONITOR", "job-monitor.js"),
        ("JOBSCHEDULING", "job-scheduling.js"),
        ("SPOOLOUTPUT", "spool-output.js"),
        ("TRANSPORTS", "transports.js"),
        ("PROCESSMONITOR", "process-monitor.js"),
        ("AUTHORIZATION", "authorization.js"),
        ("COMMANDPICKER", "command-picker.js"),
        ("BANKFILES", "bank-files.js"),
        ("BANKBALANCES", "bank-balances.js"),
        ("CASHPOSITION", "cash-position.js"),
        ("BANKITEMS", "bank-items.js"),
        ("PARTNERITEMS", "partner-items.js"),
        ("PAYMENTPROPOSALS", "payment-proposal.js"),
        ("STATEMENTS", "statements.js"),
        ("GLITEMS", "gl-items.js"),
        ("PURCHASEHISTORY", "purchase-history.js"),
        ("ACCOUNTBALANCES", "account-balances.js"),
        ("POOLINTEREST", "pool-interest.js"),
        ("GRIR", "grir.js"),
        ("PERIODS", "posting-periods.js"),
        ("VERIFICATION", "journal-verification.js"),
    ]:
        template = template.replace("@@" + marker + "@@", (SOURCE / file).read_text())
    template = template.replace(
        "@@DATA@@",
        json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(
            "<", "\\u003c"
        ),
    )
    from html import escape

    worker, notices = expression_worker()
    # Compile just the synchronous browser bindings into the trusted page module.
    # Loading from file:// and HTTPS then requires the same restrictive policy.
    engine = subprocess.run(
        [
            ROOT / "browser/expression-runtime/node_modules/.bin/esbuild",
            "--bundle",
            "--format=iife",
            "--global-name=ledgerEngine",
            "--target=es2022",
            "--log-level=error",
        ],
        cwd=runtime,
        input='export { BrowserLedger, initSync } from "./fi_ledger_lab.js";',
        text=True,
        capture_output=True,
        check=True,
    ).stdout
    template = template.replace("@@ENGINE@@", engine)
    template = template.replace(
        "@@WASM@@",
        base64.b64encode((runtime / "fi_ledger_lab_bg.wasm").read_bytes()).decode(),
    )
    template = template.replace("@@EXPRESSION@@", worker)
    template = template.replace(
        "@@NOTICES@@",
        escape((runtime / "third-party.txt").read_text() + "\n\n" + notices),
    )
    for marker, tag in [("MODULEHASH", 'script type="module"'), ("STYLEHASH", "style")]:
        content = template.split(f"<{tag}>", 1)[1].split(f"</{tag.split()[0]}>", 1)[0]
        template = template.replace(f"@@{marker}@@", content_hash(content))
    assert not re.search(r"@@[A-Z]+@@", template)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as staging:
        result = Path(staging) / output.name
        result.write_text(template, encoding="utf8")
        result.replace(output)


if __name__ == "__main__":
    bundle(ROOT / "target/reading/lab", ROOT / "play/academy.html")
