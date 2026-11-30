"""Race a refund against an application of the same supplier advance across monthly closes."""

import argparse
import calendar
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import csv
import hashlib
import io
import json
from pathlib import Path
import random
import shutil
import sqlite3
import subprocess
import threading
import time

from payment_campaign import month_date, run


def race(binary, db, day, lot, invoice, amount):
    gate = threading.Barrier(4, timeout=15)
    done = threading.Event()

    def enter(key, action):
        gate.wait()
        return subprocess.run(
            [binary, "post", db, day, key, *action, str(amount)],
            capture_output=True,
            text=True,
            timeout=30,
        )

    def reader():
        with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as connection:
            gate.wait()
            snapshots = 0
            while True:
                applied, refunded, debit, bank, rows = connection.execute(
                    """SELECT
                    (SELECT coalesce(sum(amount),0) FROM advance_applications WHERE advance=?1),
                    (SELECT coalesce(sum(amount),0) FROM advance_refunds WHERE advance=?1),
                    (SELECT coalesce(sum(amount),0) FROM lines WHERE account='2000' AND doc=?2),
                    (SELECT coalesce(sum(amount),0) FROM lines WHERE account='1000' AND doc=?3),
                    (SELECT count(*) FROM documents WHERE id IN (?2,?3))""",
                    (lot, lot + "-USE", lot + "-BACK"),
                ).fetchone()
                assert (applied, refunded, debit, bank, rows) in [
                    (0, 0, 0, 0, 0),
                    (amount, 0, amount, 0, 1),
                    (0, amount, 0, amount, 1),
                ]
                snapshots += 1
                if done.is_set() and rows:
                    return snapshots
                if done.wait(0.004) and not rows:
                    assert connection.execute(
                        "SELECT count(*) FROM documents WHERE id IN (?,?)",
                        (lot + "-USE", lot + "-BACK"),
                    ).fetchone() == (1,)

    with ThreadPoolExecutor(4) as pool:
        readers = [pool.submit(reader) for _ in range(2)]
        apply = pool.submit(enter, lot + "-USE", ["advance-apply", lot, invoice])
        refund = pool.submit(enter, lot + "-BACK", ["advance-refund", lot])
        try:
            a, b = apply.result(), refund.result()
            assert sorted([a.returncode, b.returncode]) == [0, 1], (a, b)
            loser = b if a.returncode == 0 else a
            assert "exceeds available down payment 0" in loser.stderr, loser.stderr
        finally:
            done.set()
        return a.returncode == 0, sum(r.result() for r in readers)


def check(binary, db, day, cash, assets, cost):
    actual = {
        r["account"]: int(r["as_of_JPY"])
        for r in csv.DictReader(
            io.StringIO(run(binary, "report", db, day, "balance")), delimiter="\t"
        )
    }
    assert (
        actual["Bank"],
        actual["Supplier down payments"],
        actual["Trade payables"],
        actual["Accumulated earnings"],
    ) == (cash, assets, 0, -cost)
    lines = list(
        csv.DictReader(
            io.StringIO(run(binary, "report", db, day, "advances")), delimiter="\t"
        )
    )
    assert sum(int(r["available_JPY"]) for r in lines) == assets
    assert all(int(r["available_JPY"]) >= 0 for r in lines)
    run(binary, "report", db, day, "audit")


def exercise(executable, folder, months, interval, seed):
    folder.mkdir(parents=True, exist_ok=False)
    binary = folder / "erp"
    shutil.copy2(executable, binary)
    db = folder / "advances.db"
    run(binary, "init", db)
    rng = random.Random(seed)
    cash = 10000000
    run(binary, "post", db, "2026-01-01", "START", "capital", str(cash))
    assets = cost = snapshots = applied_count = 0
    history = []
    started = time.monotonic()
    with (folder / "observations.jsonl").open("x") as log:
        for n in range(months):
            prefix = f"M{n + 1:03d}"
            day = month_date(n, 1)
            last = month_date(n, calendar.monthrange(2026 + n // 12, n % 12 + 1)[1])
            party = ["METAL", "RIM", "GRID"][n % 3]
            advance = rng.randint(1000, 6500)
            direct = rng.randint(500, 1700)
            credit = rng.randint(40, 400)
            face = 3 * advance + credit + rng.randint(20, 400)
            lot = prefix + "-LOT"
            invoice = prefix + "-INV"

            def post(key, *args):
                return run(binary, "post", db, day, prefix + "-" + key, *args)

            post("R", "advance-request", party, prefix, day, 2 * advance)
            post("LOT", "advance-pay", prefix + "-R", advance)
            post("NEXT", "advance-pay", prefix + "-R", advance)
            post("DD", "advance-direct", party, prefix, direct)
            post("INV", "ap-invoice", party, prefix, day, day, face)
            post("CN", "credit-note", invoice, prefix, day, credit)
            post("PLAN", "pay-propose", party, last)
            used, read = race(binary, db, day, lot, invoice, advance)
            snapshots += read
            applied_count += int(used)
            post("USE2", "advance-apply", prefix + "-NEXT", invoice, advance)
            stale = subprocess.run(
                [
                    binary,
                    "post",
                    db,
                    day,
                    prefix + "-STALE",
                    "pay-run",
                    prefix + "-PLAN",
                ],
                capture_output=True,
                text=True,
            )
            assert stale.returncode == 1 and "stale" in stale.stderr, stale
            post("PLAN2", "pay-propose", party, last)
            post("RUN", "pay-run", prefix + "-PLAN2")
            remainder = direct // 3
            post("BACK", "advance-refund", prefix + "-DD", direct - remainder)
            run(binary, "post", db, last, prefix + "-END", "close")
            # No AP remains after clearing. Unapplied cash accumulates in a separate asset.
            cash -= face - credit + remainder
            cost += face - credit
            assets += remainder
            check(binary, db, last, cash, assets, cost)
            with closing(sqlite3.connect(db)) as conn:
                # The bank pays only the residual left by the commercial credit and applications.
                flow = conn.execute(
                    "SELECT amount FROM lines WHERE doc=? AND account='1000'",
                    (prefix + "-RUN.1",),
                ).fetchone()
                assert flow == (
                    -(face - credit - advance - (advance if used else 0)),
                ), flow
            row = dict(
                day=last,
                bank=cash,
                advance=assets,
                cost=cost,
                winner="application" if used else "refund",
                snapshots=read,
            )
            history.append(row)
            print(json.dumps(row), file=log, flush=True)
            if n + 1 < months and interval:
                time.sleep(interval)
    for row in history:
        check(binary, db, row["day"], row["bank"], row["advance"], row["cost"])
    print(
        json.dumps(
            dict(
                months=months,
                elapsed_seconds=round(time.monotonic() - started, 3),
                seed=seed,
                application_wins=applied_count,
                refund_wins=months - applied_count,
                reader_snapshots=snapshots,
                bank=cash,
                asset=assets,
                expense=cost,
                binary_sha256=hashlib.sha256(binary.read_bytes()).hexdigest(),
            )
        ),
        flush=True,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("binary", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--months", type=int, default=12)
    p.add_argument("--interval", type=float, default=0)
    p.add_argument("--seed", type=int, default=72419)
    a = p.parse_args()
    if not 1 <= a.months <= 1000 or a.interval < 0:
        p.error("invalid campaign range")
    exercise(a.binary, a.output.resolve(), a.months, a.interval, a.seed)
