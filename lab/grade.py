"""Grade a submitted ERP Lab ledger. The submitted SQLite file is opened read-only."""

import argparse
import csv
import sqlite3
import subprocess
import sys
import tempfile
from collections import Counter
from contextlib import closing, contextmanager
from io import StringIO
from pathlib import Path

EXAM = Path(__file__).resolve().parent
DEFAULT_ERP = EXAM.parent / "target" / "debug" / "erp"
SEP = "2026-09-30"
OCT = "2026-10-31"


class EvidenceError(Exception):
    pass


def require(condition, reason):
    if not condition:
        raise EvidenceError(reason)


def erp(binary, action, db_path, *args):
    # In the browser the same rubric calls the WebAssembly build of the CLI engine.
    if callable(binary):
        return binary(action, db_path, *args)
    reply = subprocess.run(
        [str(binary), action, str(db_path), *map(str, args)],
        text=True,
        capture_output=True,
        check=False,
    )
    if reply.returncode:
        raise EvidenceError(reply.stderr.strip() or f"erp {action} failed")
    return reply.stdout


@contextmanager
def readonly(path):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        yield db


class Submission:
    def __init__(self, db, path, binary):
        self.db = db
        self.path = path
        self.binary = binary
        self.reports = {}

    def report(self, day, name):
        key = (day, name)
        if key not in self.reports:
            output = erp(self.binary, "report", self.path, day, name)
            self.reports[key] = list(csv.DictReader(StringIO(output), delimiter="\t"))
        return self.reports[key]

    def amounts(self, day, name, column):
        return {r["account"]: int(r[column]) for r in self.report(day, name)}

    def items(self, day):
        return {
            r["doc"]: (r["account"], r["party"], int(r["amount"]))
            for r in self.report(day, "open")
        }

    def consumers(self, day, kind):
        # A new document's identifier may be chosen freely by the examinee.
        result = {}
        for doc, item in self.db.execute(
            """
                SELECT d.id, c.item FROM documents d JOIN cleared_items c ON c.clearing=d.id
                WHERE d.day=? AND d.kind=?""",
            (day, kind),
        ):
            result.setdefault(doc, set()).add(item)
        return result

    def clearing_for(self, day, kind, expected, reason):
        candidates = [
            doc
            for doc, items in self.consumers(day, kind).items()
            if items == set(expected)
        ]
        require(len(candidates) == 1, reason)
        return candidates[0]

    def payment(self, day, party, amount):
        rows = list(
            self.db.execute(
                """
            SELECT i.doc FROM items i JOIN documents d ON d.id=i.doc
            WHERE d.kind='cash' AND d.day=? AND i.account='1100' AND i.party=? AND i.amount=?""",
                (day, party, -amount),
            )
        )
        require(len(rows) == 1, f"{day} の入金通知と {party} の記入が対応しない。")
        return rows[0][0]

    def september(self):
        fixed = []
        for line in (EXAM / "starter.erp").read_text(encoding="utf-8").splitlines():
            line = line.partition("#")[0].strip()
            if line:
                day, doc, kind, *args = line.split()
                fixed.append((day, doc, kind, " ".join(args)))
        submitted = list(
            self.db.execute(
                "SELECT day,id,kind,arguments FROM documents WHERE day<=? ORDER BY seq",
                (SEP,),
            )
        )
        require(submitted == fixed, "締め済み9月の入力履歴が引継帳簿と異なる。")
        bs = self.amounts(SEP, "balance", "as_of_JPY")
        pl = self.amounts(SEP, "income", "month_to_date_JPY")
        require(
            bs["Bank"] == 196540
            and bs["Trade receivables"] == 62000
            and bs["GR/IR clearing"] == 72000
            and pl["Profit for the month"] == 26540,
            "9月末の財務諸表が引継数値と不一致。",
        )
        require(
            self.items(SEP)
            == {"INV-427": ("1100", "SORA", 28500), "INV-453": ("1100", "KAWA", 33500)},
            "9月末の未決済明細を再現できない。",
        )

    def correction(self):
        reversals = list(
            self.db.execute("""
            SELECT d.id FROM reversals r JOIN documents d ON d.id=r.doc
            WHERE d.kind IN ('reverse','negative-reverse') AND d.day='2026-10-02' AND r.original='FEE-82'""")
        )
        require(
            len(reversals) == 1,
            "手数料の重複行に対する2026-10-02の reversal を確認できない。",
        )
        resets = list(
            self.db.execute("""
            SELECT d.id FROM resets r JOIN documents d ON d.id=r.doc
            WHERE d.kind='reset' AND r.clearing='CLR-55' AND d.day='2026-10-02'""")
        )
        require(len(resets) == 1, "9月の誤消込の reset とその日付を確認できない。")
        self.clearing_for(
            "2026-10-02",
            "clear",
            ["INV-427", "RC-55"],
            "入金通知 A-55 の対象と再消込が一致しない。",
        )
        bs = self.amounts("2026-10-02", "balance", "as_of_JPY")
        require(
            bs["Bank"] == 198520
            and self.items("2026-10-02")
            == {"INV-411": ("1100", "SORA", 28500), "INV-453": ("1100", "KAWA", 33500)},
            "訂正後の bank または open item が証憑と異なる。",
        )

    def supplier(self):
        bills = list(
            self.db.execute("""
            SELECT b.doc FROM supplier_bills b JOIN documents d ON d.id=b.doc
            WHERE b.receipt='GR-90' AND d.day='2026-10-03' AND d.kind='bill'""")
        )
        require(len(bills) == 1, "M-104 と goods receipt の対応を確認できない。")
        bill = bills[0][0]
        require(
            self.items("2026-10-03").get(bill) == ("2000", "METAL", -49200),
            "METAL の invoice が2026-10-03の open item と一致しない。",
        )
        pl = self.amounts("2026-10-03", "income", "month_to_date_JPY")
        require(
            pl["Purchase price variance"] == 1200,
            "入庫評価と請求の差額を確認できない。",
        )
        payments = [
            doc
            for doc, items in self.consumers("2026-10-08", "pay").items()
            if items == {doc, bill}
        ]
        require(
            len(payments) == 1 and bill not in self.items("2026-10-08"),
            "M-104 と2026-10-08の支払いの関係が成立していない。",
        )
        goods = self.report(OCT, "grir")
        require(
            len(goods) == 1
            and goods[0]["receipt"] == "GR-91"
            and int(goods[0]["pending_invoice_JPY"]) == 24000,
            "期末の未請求入庫を再照合せよ。",
        )

    def kawa(self):
        first = self.payment("2026-10-04", "KAWA", 11500)

        def open_kawa(day):
            return {
                doc: row for doc, row in self.items(day).items() if row[1] == "KAWA"
            }

        require(
            open_kawa("2026-10-04")
            == {"INV-453": ("1100", "KAWA", 33500), first: ("1100", "KAWA", -11500)},
            "4日の partial payment 状態が入金通知と一致しない。",
        )
        rem = self.clearing_for(
            "2026-10-05",
            "residual",
            ["INV-453", first],
            "5日の residual item の元明細を確認できない。",
        )
        require(
            open_kawa("2026-10-05") == {rem: ("1100", "KAWA", 22000)}
            and open_kawa(OCT) == {rem: ("1100", "KAWA", 22000)},
            "5日および月末の KAWA の残余債権を確認できない。",
        )

    def sora(self):
        last = self.payment("2026-10-07", "SORA", 28500)
        self.clearing_for(
            "2026-10-07",
            "clear",
            ["INV-411", last],
            "A-77 の支払指定と2026-10-07の消込関係が一致しない。",
        )
        require(
            all(row[1] != "SORA" for row in self.items(OCT).values()),
            "月末に SORA の未消込明細が残っている。",
        )

    def statements(self):
        bs = self.amounts(OCT, "balance", "as_of_JPY")
        expected = {
            "Bank": 189320,
            "Trade receivables": 22000,
            "Trade payables": 0,
            "GR/IR clearing": 24000,
            "Finished goods": 20000,
            "Assets": 231320,
            "Liabilities and equity": 231320,
            "Accumulated earnings": 27320,
        }
        require(
            all(bs.get(name) == amount for name, amount in expected.items()),
            "10月末の balance sheet と証憑が一致しない。",
        )
        pl = self.amounts(OCT, "income", "month_to_date_JPY")
        require(
            pl["Profit for the month"] == 780
            and pl["Operating expenses"] == -1980
            and pl["Purchase price variance"] == 1200
            and pl["Sales revenue"] == 0
            and pl["Cost of goods sold"] == 0,
            "10月単月の損益内訳を再計算せよ。",
        )
        # The public audit report itself checks detailed ledgers against the G/L.
        self.report(SEP, "audit")
        self.report(OCT, "audit")

    def close_and_replay(self):
        closures = list(
            self.db.execute("""
            SELECT p.last_day FROM periods p JOIN documents d ON d.id=p.closing_doc
            WHERE d.kind='close' AND d.day=p.last_day ORDER BY p.last_day""")
        )
        require(closures == [(SEP,), (OCT,)], "9月と10月の締め記録を確認できない。")
        docs = list(
            self.db.execute("SELECT day,id,kind,arguments FROM documents ORDER BY seq")
        )
        require(all(row[0] <= OCT for row in docs), "試験対象期間外の追記がある。")
        # C-31 attests that these are all October events. A fabricated debit
        # and compensating reversal can leave every closing balance unchanged.
        expected = [
            ("02", "reset"),
            ("02", "clear"),
            ("02", "reverse"),
            ("03", "bill"),
            ("04", "cash"),
            ("05", "residual"),
            ("07", "cash"),
            ("07", "clear"),
            ("08", "pay"),
            ("31", "close"),
        ]
        actual = Counter(
            (day, "reverse" if kind == "negative-reverse" else kind)
            for day, _, kind, _ in docs
            if day > SEP
        )
        require(
            actual == Counter(("2026-10-" + day, kind) for day, kind in expected),
            "C-31 の証憑綴りに対応しない取引または日付がある。",
        )
        verify_replay(self.db, self.binary, docs)


def verify_replay(db, binary, docs):
    with tempfile.TemporaryDirectory() as tmp:
        replay = Path(tmp) / "replay.db"
        script = Path(tmp) / "events.erp"
        script.write_text("\n".join(" ".join(row) for row in docs), encoding="utf-8")
        erp(binary, "init", replay)
        erp(binary, "run", replay, script)
        erp(binary, "run", replay, script)
        with readonly(replay) as other:
            # Compare all restored application tables (including master data and links),
            # not just closing balances. Only trusted table names from the fresh DB enter SQL.
            for (table,) in other.execute(
                "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            ):
                name = '"' + table.replace('"', '""') + '"'
                # Deterministic ordering is necessary for tables without an integer PK.
                cols = len(other.execute(f"SELECT * FROM {name} LIMIT 0").description)
                order = ",".join(str(n + 1) for n in range(cols))
                query = f"SELECT * FROM {name} ORDER BY {order}"
                require(
                    list(other.execute(query)) == list(db.execute(query)),
                    f"入力を二度再生した帳簿と {table} の記録が一致しない。",
                )


RUBRIC = [
    (15, "9月末を復元", Submission.september),
    (20, "誤記と誤消込の訂正", Submission.correction),
    (15, "仕入先請求・支払・GR/IR", Submission.supplier),
    (15, "部分入金と残余明細", Submission.kawa),
    (15, "2回目の入金指定", Submission.sora),
    (10, "10月の財務諸表", Submission.statements),
    (10, "締めと履歴の再生成", Submission.close_and_replay),
]


@contextmanager
def snapshot_of(path, binary=DEFAULT_ERP):
    # All grading queries see the same committed version, even with an active workbench.
    with tempfile.TemporaryDirectory() as tmp:
        snapshot = Path(tmp) / "submission.db"
        with readonly(path) as src, closing(sqlite3.connect(snapshot)) as dest:
            require(
                src.execute("PRAGMA application_id").fetchone() == (1163022412,),
                "ERP Lab の DB を指定せよ。",
            )
            src.backup(dest)
        # Bring an older submission forward on the private copy used for grading.
        erp(binary, "init", snapshot)
        yield snapshot


def grade(path, binary):
    with snapshot_of(path, binary) as snapshot:
        marks = []
        with readonly(snapshot) as db:
            submission = Submission(db, snapshot, binary)
            for points, label, test in RUBRIC:
                try:
                    test(submission)
                    marks.append((points, label, ""))
                except (EvidenceError, sqlite3.Error, KeyError, ValueError) as error:
                    marks.append((0, label, str(error)))
        return marks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("submission", type=Path)
    parser.add_argument("--erp", type=Path, default=DEFAULT_ERP)
    args = parser.parse_args()
    try:
        marks = grade(args.submission, args.erp.resolve())
    except (sqlite3.Error, OSError, EvidenceError) as error:
        print(error, file=sys.stderr)
        return 2
    score = sum(points for points, _, _ in marks)
    for (points, label, reason), (maximum, _, _) in zip(marks, RUBRIC):
        print(f"{points:2d}/{maximum:2d}  {label}" + (f" — {reason}" if reason else ""))
    print(f"{score}/100")
    return 0 if score == 100 else 1


if __name__ == "__main__":
    sys.exit(main())
