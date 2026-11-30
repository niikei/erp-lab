"""Migrate a private copy of a completed endurance ledger and verify each archived date."""

import argparse
import csv
import datetime as dt
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import io
import json
import re
import sqlite3
import subprocess
import tempfile
import zipfile
from contextlib import closing
from pathlib import Path


def command(binary, *args):
    return subprocess.check_output(
        [str(binary), *map(str, args)], text=True, timeout=60
    )


def report(binary, db, day, name):
    output = command(binary, "report", db, day, name)
    return list(csv.DictReader(io.StringIO(output), delimiter="\t"))


# Canonical content hash (table name and JSON rows in full-column order).
CORE = (
    "documents",
    "lines",
    "items",
    "links",
    "cleared_items",
    "movements",
    "periods",
)
PAYMENTS = (
    "payment_proposals",
    "payment_proposal_rows",
    "payment_runs",
    "payment_run_entries",
    "credit_notes",
    "discount_terms",
    "discount_tiers",
)


def fingerprint(db, tables=CORE):
    digest = hashlib.sha256()
    for table in tables:
        columns = len(db.execute(f"SELECT * FROM {table} LIMIT 0").description)
        order = ",".join(str(i + 1) for i in range(columns))
        digest.update(table.encode() + b"\0")
        for row in db.execute(f"SELECT * FROM {table} ORDER BY {order}"):
            digest.update(json.dumps(row, separators=(",", ":")).encode() + b"\n")
    return digest.hexdigest()


def check_daily(binary, db, observations):
    cash = 1_000_000
    closes = 0
    first = dt.date(2026, 1, 2)
    for i, entry in enumerate(observations):
        day = first + dt.timedelta(days=i)
        assert entry["day"] == day.isoformat() and entry["turns"] == i + 1
        cash -= sum(1 + (i + j) % 31 for j in range(4))
        assert entry["bank"] == cash
        balance = {
            r["account"]: int(r["as_of_JPY"])
            for r in report(binary, db, day, "balance")
        }
        assert (
            balance["Bank"]
            == balance["Assets"]
            == balance["Liabilities and equity"]
            == cash
        )
        assert balance["Accumulated earnings"] == cash - 1_000_000
        if (day + dt.timedelta(days=1)).month != day.month:
            closes += 1
            bridge = report(binary, db, day, "cash-bridge")
            assert int(bridge[-1]["JPY"]) == 0
    return 1 + 4 * len(observations) + closes, closes


def check_monthly(binary, db, observations):
    completed_profit = year_profit = count = 0
    previous_cash = opening_cash = 0
    for i, entry in enumerate(observations):
        day = dt.date.fromisoformat(entry["month"])
        year, month = divmod(i, 12)
        assert (day.year, day.month) == (2026 + year, month + 1)
        assert (day + dt.timedelta(days=1)).day == 1
        if month == 0:
            completed_profit += year_profit
            year_profit = 0
            opening_cash = previous_cash
        year_profit += entry["profit"]
        cash, assets = entry["bank"], entry["assets"]
        previous_cash = cash
        count += entry["events"]
        balance = {
            r["account"]: int(r["as_of_JPY"])
            for r in report(binary, db, day, "balance")
        }
        assert balance["Bank"] == cash
        assert balance["Assets"] == balance["Liabilities and equity"] == assets
        assert balance["Accumulated earnings"] == completed_profit + year_profit
        assert (
            int(report(binary, db, day, "income")[-1]["month_to_date_JPY"])
            == entry["profit"]
        )
        fiscal = {r["code"]: r for r in report(binary, db, day, "fiscal")}
        assert int(fiscal["1000"]["opening_signed_JPY"]) == opening_cash
        assert int(fiscal["1000"]["closing_signed_JPY"]) == cash
        assert int(fiscal["RE-BF"]["opening_signed_JPY"]) == -completed_profit
        assert fiscal["TOTAL"]["debit_turnover"] == fiscal["TOTAL"]["credit_turnover"]
        assert fiscal["TOTAL"]["closing_signed_JPY"] == "0"
        statement = {
            r["node"]: int(r["amount_JPY"]) for r in report(binary, db, day, "fsv")
        }
        assert statement["SYS.A"] == statement["SYS.C"] == assets + max(-cash, 0)
        assert statement["SYS.BF"] == completed_profit
        assert statement["SYS.PL"] == statement["SYS.CY"] == year_profit
        open_ids = {r["doc"] for r in report(binary, db, day, "open")}
        prefix = day.strftime("%Y%m")
        assert open_ids == {prefix + "-RES", prefix + "-B-KIT"}
        command(binary, "report", db, day, "audit")
    return count, len(observations)


def check_payments(binary, db, observations):
    cash = 800_000_000
    prior_reads = 0
    with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as reader:
        for i, entry in enumerate(observations):
            day = dt.date.fromisoformat(entry["month"])
            year, month = divmod(i, 12)
            assert (day.year, day.month) == (2026 + year, month + 1)
            assert (day + dt.timedelta(days=1)).day == 1
            first = day.replace(day=1)
            prefix = day.strftime("%Y%m") + "-"
            args = dict(
                reader.execute(
                    "SELECT id,arguments FROM documents WHERE day=? ORDER BY seq",
                    (first.isoformat(),),
                )
            )

            # Calculate from each month's original voucher requests, using decimal
            # commercial rounding and the contracted rate, independent of the Rust engine.
            def amount(key):
                return int(args[prefix + key].split()[-1])

            a, b, c = (amount(key) for key in ["A", "B", "C"])
            cn, off, bps = (amount(key) for key in ["CN", "OFF", "TERMS"])
            assert (c, bps) == (off, 200) and a > 0 and b > cn
            principal = b - cn
            discount = int(
                (Decimal(principal * bps) / Decimal(10_000)).quantize(
                    1, rounding=ROUND_HALF_UP
                )
            )
            net = a + principal - discount
            cash -= net
            assert (net, cash) == (entry["paid"], entry["bank"])
            assert entry["reader_snapshots"] >= prior_reads + 3
            prior_reads = entry["reader_snapshots"]
            expected = {"A": -a, "B": -b, "C": -c, "CN": cn, "OFF": off}
            assert {
                (r["doc"], r["party"], int(r["amount"]))
                for r in report(binary, db, first, "open")
            } == {(prefix + key, "RIM", value) for key, value in expected.items()}
            assert not report(binary, db, day, "open")
            balance = {
                r["account"]: int(r["as_of_JPY"])
                for r in report(binary, db, day, "balance")
            }
            assert (
                balance["Bank"]
                == balance["Assets"]
                == balance["Liabilities and equity"]
                == cash
            )
            assert balance["Trade payables"] == 0
            assert (
                int(report(binary, db, day, "income")[-1]["month_to_date_JPY"]) == -net
            )
            settlements = {
                r["invoice"]: (
                    r["disposition"],
                    int(r["proposed_cash_JPY"]),
                    r["payment"],
                )
                for r in report(binary, db, day, "payment-history")
                if r["proposal"] == prefix + "PLAN"
            }
            assert settlements == {
                prefix + "A": ("due-before-next-run", a, prefix + "RUN.1"),
                prefix + "B": (
                    "discount-expires",
                    principal - discount,
                    prefix + "RUN.2",
                ),
                prefix + "C": ("credit-offset", 0, prefix + "RUN.3"),
            }
    return 1 + 12 * len(observations), len(observations)


def check_allocations(binary, db, observations):
    from allocation_campaign import CENTERS, expected, check_date

    cash = 800_000_000
    cumulative = [0] * len(CENTERS)
    for row in observations:
        allocated = expected(row["amount"], row["weights"])
        assert list(allocated) == row["allocated"]
        cumulative = [old + new for old, new in zip(cumulative, allocated)]
        cash -= row["amount"]
        assert cumulative == row["cumulative"] and cash == row["bank"]
        check_date(binary, db, row["month"], allocated, cumulative, cash)
        details = [
            r
            for r in report(binary, db, row["month"], "distribution")
            if r["doc"] == row["winner"]
        ]
        assert {r["receiver"]: int(r["allocated_JPY"]) for r in details} == dict(
            zip(CENTERS, allocated)
        )
    return 1 + 3 * len(observations), len(observations)


def check_browser(binary, db, observations):
    cash = 2_000_000
    paid = ordinary = 0
    for i, row in enumerate(observations):
        expense = 300 + i * 719 % 3500
        correction = 100 + i * 521 % 900
        cash -= expense
        paid += expense
        ordinary += correction
        assert (
            row["expense"],
            row["ordinary_reversal"],
            row["negative_reversal"],
            row["bank"],
        ) == (expense, correction, 200 + i * 983 % 1800, cash)
        by_code = {r["code"]: r for r in report(binary, db, row["month"], "trial")}
        assert int(by_code["1000"]["debit_balance"]) == cash
        assert int(by_code["5100"]["debit_turnover"]) == paid + ordinary
        assert int(by_code["5100"]["credit_turnover"]) == ordinary
        assert (
            int(report(binary, db, row["month"], "income")[-1]["month_to_date_JPY"])
            == -expense
        )
        command(binary, "report", db, row["month"], "audit")
    return 1 + 6 * len(observations), len(observations)


def check_advances(binary, db, observations):
    from advance_campaign import check

    cash = 10_000_000
    assets = cost = 0
    with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as reader:
        for i, row in enumerate(observations):
            prefix = f"M{i + 1:03d}-"
            records = dict(
                reader.execute(
                    "SELECT id,arguments FROM documents WHERE id GLOB ?",
                    (prefix + "*",),
                )
            )
            face = int(records[prefix + "INV"].split()[-1])
            price_cut = int(records[prefix + "CN"].split()[-1])
            direct = int(records[prefix + "DD"].split()[-1])
            refund = int(records[prefix + "BACK"].split()[-1])
            cash -= face - price_cut + direct - refund
            assets += direct - refund
            cost += face - price_cut
            assert (cash, assets, cost) == (row["bank"], row["advance"], row["cost"])
            assert row["winner"] == (
                "application" if prefix + "LOT-USE" in records else "refund"
            )
            assert (prefix + "LOT-USE" in records) != (prefix + "LOT-BACK" in records)
            assert prefix + "STALE" not in records
            check(binary, db, row["day"], cash, assets, cost)
    return 1 + 14 * len(observations), len(observations)


def ident(value):
    return '"' + value.replace('"', '""') + '"'


def original_layout(reader):
    return {
        name: [c[1] for c in reader.execute(f"PRAGMA table_info({ident(name)})")]
        for (name,) in reader.execute(
            "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    }


def projection(reader, layout, original_accounts):
    # A later release adds charts and columns. Compare all original fields, on every
    # original table. Include every transaction row and precisely the original chart.
    digest = hashlib.sha256()
    for name, columns in layout.items():
        keys = ",".join(map(ident, columns))
        sql = f"SELECT {keys} FROM {ident(name)}"
        params = []
        if name == "accounts":
            sql += " WHERE code IN (" + ",".join("?" for _ in original_accounts) + ")"
            params = original_accounts
        digest.update(
            json.dumps([name, columns], separators=(",", ":")).encode() + b"\n"
        )
        for record in reader.execute(sql + " ORDER BY " + keys, params):
            digest.update(json.dumps(record, separators=(",", ":")).encode() + b"\n")
    return digest.hexdigest()


CAMPAIGNS = {
    "daily": ("endurance.db", check_daily, CORE),
    "monthly": ("calendar.db", check_monthly, CORE),
    "payments": ("payments.db", check_payments, CORE + PAYMENTS),
    "allocations": (
        "allocations.db",
        check_allocations,
        CORE + ("center_assignments", "center_distributions", "distribution_receivers"),
    ),
    "browser": ("submitted.db", check_browser, CORE + ("reversals",)),
    "advances": (
        "advances.db",
        check_advances,
        CORE
        + PAYMENTS
        + (
            "advance_requests",
            "supplier_advances",
            "advance_applications",
            "advance_refunds",
        ),
    ),
}


def verify(binary, folder, kind):
    filename, history_check, tables = CAMPAIGNS[kind]
    rows = [
        json.loads(line)
        for line in (folder / "observations.jsonl").read_text().splitlines()
    ]
    assert rows, "no completed observations"
    source = (folder / filename).resolve()
    with tempfile.TemporaryDirectory() as temp:
        copy = Path(temp) / "snapshot.db"
        with (
            closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as src,
            closing(sqlite3.connect(copy)) as dst,
        ):
            src.backup(dst)
            original_schema = dst.execute("PRAGMA user_version").fetchone()[0]
            baseline = fingerprint(dst, tables)
            layout = original_layout(dst)
            chart = [row[0] for row in dst.execute("SELECT code FROM accounts")]
            identity = projection(dst, layout, chart)
        command(binary, "init", copy)
        expected_docs, closes = history_check(binary, copy, rows)
        with closing(sqlite3.connect(copy)) as upgraded:
            version = upgraded.execute("PRAGMA user_version").fetchone()[0]
            assert upgraded.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
            assert not upgraded.execute("PRAGMA foreign_key_check").fetchall()
            assert (
                upgraded.execute("SELECT count(*) FROM documents").fetchone()[0]
                == expected_docs
            )
            assert (
                upgraded.execute("SELECT count(*) FROM periods").fetchone()[0] == closes
            )
            assert fingerprint(upgraded, tables) == baseline
            assert projection(upgraded, layout, chart) == identity
            first = upgraded.execute(
                "SELECT day,id,kind,arguments FROM documents ORDER BY seq LIMIT 1"
            ).fetchone()
        assert (
            command(binary, "post", copy, *first[:3], *first[3].split()).strip()
            == "already posted"
        )
        with closing(sqlite3.connect(copy)) as after_retry:
            assert fingerprint(after_retry, tables) == baseline
            assert projection(after_retry, layout, chart) == identity
        return dict(
            campaign=kind,
            schema_from=original_schema,
            schema_to=version,
            observations=len(rows),
            documents=expected_docs,
            closes=closes,
            rows_sha256=baseline,
            original_tables=len(layout),
            original_fields_sha256=identity,
        )


def verify_archive(binary, archive):
    """Recover only the two named files per run, then recheck the recorded result."""
    with zipfile.ZipFile(archive) as files:
        manifest = json.loads(files.read("manifest.json"))
        assert manifest["format"] == 1
        for record in manifest["runs"]:
            kind = record["verification"]["campaign"]
            key = record["key"]
            assert re.fullmatch(r"[a-z0-9-]+", key)
            ledger = CAMPAIGNS[kind][0]
            with tempfile.TemporaryDirectory() as temp:
                folder = Path(temp)
                for name, expected in [
                    (ledger, record["database_sha256"]),
                    ("observations.jsonl", record["observations_sha256"]),
                ]:
                    content = files.read(key + "/" + name)
                    assert hashlib.sha256(content).hexdigest() == expected
                    (folder / name).write_bytes(content)
                result = verify(binary, folder, kind)
                assert result == record["verification"], (key, result)
                print(json.dumps({"key": key, **result}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument(
        "--archive",
        type=Path,
        help="recheck every database and observation in the published evidence ZIP",
    )
    for kind in CAMPAIGNS:
        parser.add_argument("--" + kind, type=Path, action="append", default=[])
    args = parser.parse_args()
    if not args.archive and not any(getattr(args, kind) for kind in CAMPAIGNS):
        parser.error("select at least one completed campaign")
    if args.archive:
        verify_archive(args.binary.resolve(), args.archive)
    for kind in CAMPAIGNS:
        for folder in getattr(args, kind):
            print(json.dumps(verify(args.binary.resolve(), folder, kind)), flush=True)
