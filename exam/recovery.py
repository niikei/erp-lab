"""Prepare and accept a recovered payment ledger against independent FI evidence."""

import argparse
import json
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from grade import DEFAULT_ERP, EXAM, EvidenceError, Submission, erp, readonly

DAY = "2026-04-11"
BANK_ADVICE = {
    "date": DAY,
    "reference": "RIM-10",
    "beneficiary": "RIM",
    "debit_JPY": 118200,
    "components_JPY": {"A-DUE": 30000, "B-EARLY": 88200},
    "opening_bank_JPY": 300000,
}
AP_CONFIRMATION = {
    "zero_cash_invoice": "E-ZERO",
    "open_JPY": {"PINE": {"OTHER": 4000}, "RIM": {"C-HOLD": 50000, "D-NEXT": 12000}},
}


def copy_database(source, destination):
    # Reserve a new name. Online Backup would otherwise replace an existing database.
    with readonly(source) as src:
        destination.touch(exist_ok=False)
        try:
            with closing(sqlite3.connect(destination)) as dst:
                src.backup(dst)
        except sqlite3.Error:
            destination.unlink()
            raise


def prepare(folder, binary):
    folder.mkdir(parents=True, exist_ok=False)
    commands = [
        line
        for line in (EXAM.parent / "cases/payment-run.erp").read_text().splitlines()
        if line and not line.startswith("#")
    ]
    boundary = next(i for i, line in enumerate(commands) if line.split()[1] == "RUN")
    before = commands[:boundary]
    after = [line for line in commands[boundary:] if line.split()[0] <= DAY]
    with tempfile.TemporaryDirectory() as temp:
        script = Path(temp) / "before.erp"
        script.write_text("\n".join(before) + "\n")
        live = Path(temp) / "live.db"
        erp(binary, "init", live)
        erp(binary, "run", live, script)
        copy_database(live, folder / "backup.db")
    (folder / "requests.erp").write_text("\n".join(after) + "\n")
    for name, evidence in [
        ("bank-advice", BANK_ADVICE),
        ("ap-control", AP_CONFIRMATION),
    ]:
        (folder / (name + ".json")).write_text(json.dumps(evidence, indent=2) + "\n")
    print("Recovery point: PLAN, April 10. Acceptance date: April 11.")


def accept(path, binary):
    with readonly(path) as db:
        # Take one stable view for SQL and all separate Rust report processes.
        with tempfile.TemporaryDirectory() as temp:
            snapshot = Path(temp) / "acceptance.db"
            with closing(sqlite3.connect(snapshot)) as dst:
                db.backup(dst)
            with readonly(snapshot) as reader:
                submission = Submission(reader, snapshot, binary)
                tests = evidence_checks(submission)
    for label, good in tests.items():
        print(f"{'PASS' if good else 'FAIL'}  {label}")
    return all(tests.values())


def evidence_checks(submission):
    db = submission.db
    bank = BANK_ADVICE
    ap = AP_CONFIRMATION
    bank_rows = db.execute(
        """SELECT b.bank_ref, b.amount, d.day, e.book_doc FROM bank_lines b
           JOIN documents d ON d.id=b.doc JOIN bank_matches m ON m.statement=b.doc
           JOIN bank_match_entries e ON e.match_id=m.doc
           WHERE NOT EXISTS (SELECT 1 FROM bank_resets r WHERE r.match_id=m.doc)
           ORDER BY e.book_doc"""
    ).fetchall()
    payments = db.execute(
        """SELECT e.invoice, e.payment, coalesce(-sum(l.amount), 0)
           FROM payment_run_entries e LEFT JOIN lines l
             ON l.doc=e.payment AND l.account='1000'
           JOIN payment_runs r ON r.doc=e.run
           JOIN payment_proposals p ON p.doc=r.proposal
           WHERE p.supplier=? AND r.doc='RUN' AND r.proposal='PLAN'
           GROUP BY e.invoice, e.payment""",
        (bank["beneficiary"],),
    ).fetchall()
    expected_amounts = {**bank["components_JPY"], ap["zero_cash_invoice"]: 0}
    expected_links = sorted(
        (bank["reference"], -bank["debit_JPY"], DAY, doc)
        for invoice, doc, _ in payments
        if invoice in bank["components_JPY"]
    )
    pending = {
        doc: ("2000", party, -amount)
        for party, invoices in ap["open_JPY"].items()
        for doc, amount in invoices.items()
    }
    balance = submission.amounts(DAY, "balance", "as_of_JPY")
    return {
        "SQLite integrity and foreign keys": db.execute(
            "PRAGMA integrity_check"
        ).fetchall()
        == [("ok",)]
        and not db.execute("PRAGMA foreign_key_check").fetchall(),
        "Recovery boundary PLAN through CLEAR-ST, no later business": db.execute(
            "SELECT id FROM documents ORDER BY seq DESC LIMIT 1"
        ).fetchone()
        == ("CLEAR-ST",)
        and db.execute("SELECT max(day) FROM documents").fetchone() == (DAY,),
        "Book bank equals opening amount less the bank's debit": balance["Bank"]
        == bank["opening_bank_JPY"] - bank["debit_JPY"],
        "Approved run contains two cash payments and one credit offset": len(payments)
        == 3
        and {invoice: amount for invoice, _, amount in payments} == expected_amounts,
        "Bank reference and date matched once to the two cash documents": len(
            expected_links
        )
        == 2
        and bank_rows == expected_links
        and db.execute("SELECT count(*) FROM bank_lines").fetchone() == (1,),
        "Three outstanding invoices agree by supplier and amount": submission.items(DAY)
        == pending,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["prepare", "restore", "accept"])
    parser.add_argument("folder", type=Path)
    parser.add_argument("--erp", type=Path, default=DEFAULT_ERP)
    args = parser.parse_args()
    dest = args.folder / "ledger.db"
    try:
        if args.action == "prepare":
            prepare(args.folder, args.erp.resolve())
        elif args.action == "restore":
            copy_database(args.folder / "backup.db", dest)
            print(f"Recovered to {dest}.")
        elif not accept(dest, args.erp.resolve()):
            sys.exit(1)
    except (OSError, sqlite3.Error, EvidenceError) as error:
        sys.exit(str(error))
