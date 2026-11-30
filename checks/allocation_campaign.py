"""Race different distributions of one voucher and check the cheapest whole-yen rounding."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import csv
import datetime as dt
from fractions import Fraction
import hashlib
import io
import itertools
import json
from pathlib import Path
import random
import shutil
import sqlite3
import subprocess
import threading
import time

from payment_campaign import month_date, run


CENTERS = ("ASSY", "FINISH", "PACK")


def expected(total, weights):
    """Enumerate all round-up choices. Break ties in ascending center-code order."""
    quotas = [Fraction(total * w, sum(weights)) for w in weights]
    near = [{int(q), -(-q.numerator // q.denominator)} for q in quotas]
    candidates = (v for v in itertools.product(*near) if sum(v) == total)
    return min(
        candidates,
        key=lambda v: (
            sum(abs(rounded - q) for rounded, q in zip(v, quotas)),
            tuple(-rounded for rounded in v),
        ),
    )


def report(binary, db, date, name):
    return list(
        csv.DictReader(
            io.StringIO(run(binary, "report", db, date, name)), delimiter="\t"
        )
    )


def submit_rivals(binary, db, charge, day, prefix, weights):
    barrier = threading.Barrier(4, timeout=15)
    done = threading.Event()
    args = [
        token
        for center, weight in zip(CENTERS, weights)
        for token in (center, str(weight))
    ]

    def write(id):
        barrier.wait()
        return subprocess.run(
            [binary, "post", db, day, id, "distribute", charge, "1", *args],
            capture_output=True,
            text=True,
            timeout=30,
        )

    def watch():
        with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as reader:
            barrier.wait()
            observations = 0
            while True:
                rows = reader.execute(
                    """SELECT d.doc,
                      (SELECT count(*) FROM distribution_receivers r WHERE r.distribution=d.doc),
                      (SELECT count(*) FROM center_assignments c WHERE c.doc=d.doc),
                      (SELECT count(*) FROM lines l WHERE l.doc=d.doc),
                      (SELECT sum(amount) FROM lines l WHERE l.doc=d.doc),
                      (SELECT sum(amount) FROM distribution_receivers r WHERE r.distribution=d.doc)
                    FROM center_distributions d WHERE d.source_doc=?""",
                    (charge,),
                ).fetchall()
                assert len(rows) <= 1, rows
                for doc, receivers, assigned, lines, net, total in rows:
                    assert doc in (prefix + "X", prefix + "Y") and receivers == 3
                    assert 2 <= lines == assigned <= 4 and net == 0 and total > 0
                observations += 1
                if done.wait(0.003):
                    return observations

    with ThreadPoolExecutor(4) as pool:
        readers = [pool.submit(watch) for _ in range(2)]
        writers = {
            prefix + name: pool.submit(write, prefix + name) for name in ("X", "Y")
        }
        try:
            replies = {key: future.result() for key, future in writers.items()}
        finally:
            done.set()
        counts = sum(reader.result() for reader in readers)
    winners = [
        key
        for key, r in replies.items()
        if r.returncode == 0 and r.stdout.strip() == "posted"
    ]
    losers = [
        key
        for key, r in replies.items()
        if r.returncode != 0 and "active distribution" in r.stderr
    ]
    assert len(winners) == len(losers) == 1, replies
    return winners[0], counts


def check_date(binary, db, day, month, cumulative, bank):
    actual = {
        r["center"]: (int(r["month_to_date_JPY"]), int(r["as_of_JPY"]))
        for r in report(binary, db, day, "center-actuals")
    }
    assert all(
        actual.get(c, (0, 0)) == (m, t) for c, m, t in zip(CENTERS, month, cumulative)
    ), (day, actual)
    assert actual.get("UTIL") == (0, 0)
    balance = {
        r["account"]: int(r["as_of_JPY"]) for r in report(binary, db, day, "balance")
    }
    assert balance["Bank"] == bank and balance["Accumulated earnings"] == -sum(
        cumulative
    )
    assert int(report(binary, db, day, "income")[-1]["month_to_date_JPY"]) == -sum(
        month
    )


def exercise(executable, folder, months, interval, seed):
    folder.mkdir(parents=True, exist_ok=False)
    binary, db = folder / "erp", folder / "allocations.db"
    shutil.copy2(executable, binary)
    print(
        "Executable SHA-256",
        hashlib.sha256(binary.read_bytes()).hexdigest(),
        flush=True,
    )
    run(binary, "init", db)
    cash = 800_000_000
    run(binary, "post", db, "2026-01-01", "CAP", "capital", cash)
    cumulative = [0, 0, 0]
    rng = random.Random(seed)
    began = time.monotonic()
    with (folder / "observations.jsonl").open("x") as log:
        for i in range(months):
            # Include exact quotients, one-yen ties, the 4/5-yen paradox and ordinary bills.
            total, weights = [
                (1, (1, 1, 1)),
                (4, (5, 3, 1)),
                (5, (5, 3, 1)),
                (12, (2, 3, 1)),
                (
                    rng.randrange(10_000, 200_000),
                    tuple(rng.randrange(1, 100) for _ in CENTERS),
                ),
            ][i % 5]
            first, day = month_date(i, 1), month_date(i, 20)
            last = (
                dt.date.fromisoformat(month_date(i + 1, 1)) - dt.timedelta(days=1)
            ).isoformat()
            prefix = first[:7].replace("-", "") + "-"
            charge = prefix + "CHARGE"
            run(
                binary,
                "post",
                db,
                first,
                charge,
                "journal",
                prefix + "METER",
                first,
                "5100.UTIL",
                "D",
                total,
                "1000",
                "C",
                total,
            )
            winner, reads = submit_rivals(binary, db, charge, day, prefix, weights)
            allocation = expected(total, weights)
            rows = {
                r["receiver"]: (int(r["weight"]), int(r["allocated_JPY"]))
                for r in report(binary, db, day, "distribution")
                if r["doc"] == winner
            }
            assert rows == dict(zip(CENTERS, zip(weights, allocation))), rows
            cumulative = [old + new for old, new in zip(cumulative, allocation)]
            cash -= total
            run(binary, "post", db, last, prefix + "CLOSE", "close")
            check_date(binary, db, last, allocation, cumulative, cash)
            log.write(
                json.dumps(
                    dict(
                        month=last,
                        source=charge,
                        winner=winner,
                        amount=total,
                        weights=weights,
                        allocated=allocation,
                        cumulative=cumulative,
                        bank=cash,
                        reader_snapshots=reads,
                        elapsed_seconds=round(time.monotonic() - began, 2),
                    )
                )
                + "\n"
            )
            log.flush()
            if i + 1 < months and interval:
                time.sleep(interval)
    for line in (folder / "observations.jsonl").read_text().splitlines():
        row = json.loads(line)
        check_date(
            binary, db, row["month"], row["allocated"], row["cumulative"], row["bank"]
        )
    with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as reader:
        assert reader.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        assert not reader.execute("PRAGMA foreign_key_check").fetchall()
        assert reader.execute("SELECT count(*) FROM documents").fetchone() == (
            1 + months * 3,
        )
        assert reader.execute(
            "SELECT count(*) FROM distribution_receivers"
        ).fetchone() == (months * 3,)
    print(
        f"{months} competing allocation pairs, {months} closed periods rechecked. Final bank {cash} JPY."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--months", type=int, default=6)
    parser.add_argument("--interval", type=float, default=0)
    parser.add_argument("--seed", type=int, default=81063)
    args = parser.parse_args()
    if not 1 <= args.months <= 1000 or args.interval < 0:
        parser.error("invalid run length or interval")
    exercise(args.binary, args.output.resolve(), args.months, args.interval, args.seed)
