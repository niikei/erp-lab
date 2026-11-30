"""Exercise a persistent ledger with concurrent CLI clients and a month-end observer."""

import argparse
import concurrent.futures
import datetime as dt
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import time


def run(binary, *args):
    return subprocess.run(
        [binary, *map(str, args)],
        check=True,
        text=True,
        capture_output=True,
        timeout=30,
    ).stdout


def observe(path):
    with sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True) as reader:
        reader.execute("BEGIN")
        totals = reader.execute("""
            SELECT l.doc, sum(l.amount) FROM lines l GROUP BY l.doc
            HAVING sum(l.amount) <> 0
        """).fetchall()
        if totals:
            raise AssertionError(totals)
        return reader.execute("SELECT count(*) FROM documents").fetchone()[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--seconds", type=float, default=0)
    parser.add_argument("--interval", type=float, default=30)
    parser.add_argument(
        "--output",
        type=Path,
        required=True,
        help="new directory for the database and observations",
    )
    args = parser.parse_args()
    if args.interval <= 0 or args.seconds < 0:
        parser.error("interval must be positive and duration nonnegative")
    dest = args.output.resolve()
    dest.mkdir(parents=True, exist_ok=False)
    # Keep the tested executable immutable while the worktree is edited or rebuilt.
    binary = dest / "erp"
    binary.write_bytes(args.binary.read_bytes())
    binary.chmod(0o700)
    digest = hashlib.sha256(binary.read_bytes()).hexdigest()
    db = dest / "endurance.db"
    start = time.monotonic()
    run(binary, "init", db)
    run(binary, "post", db, "2026-01-01", "seed", "capital", "1000000")
    seed_report = run(binary, "report", db, "2026-01-01", "all")
    day = dt.date(2026, 1, 2)
    turns = 0
    expected_cash = 1000000
    closed = 0
    with (dest / "observations.jsonl").open("x") as out:
        while True:
            iso = day.isoformat()
            # Four independent writers resend each request. Readers can see either
            # side of a commit, but never its header with only one journal line.
            events = [(f"E{turns}-{i}", 1 + (turns + i) % 31) for i in range(4)]
            with concurrent.futures.ThreadPoolExecutor(max_workers=8) as workers:
                results = [
                    workers.submit(run, binary, "post", db, iso, key, "expense", amount)
                    for key, amount in events * 2
                ]
                snapshots = [workers.submit(observe, db) for _ in range(3)]
                replies = sorted(f.result().strip() for f in results)
                assert replies == ["already posted"] * 4 + ["posted"] * 4
                for snapshot in snapshots:
                    assert snapshot.result() >= 1 + 4 * turns + closed
            expected_cash -= sum(amount for _, amount in events)
            if (day + dt.timedelta(days=1)).month != day.month:
                run(binary, "post", db, iso, f"C{turns}", "close")
                closed += 1
            balance = run(binary, "report", db, iso, "balance")
            assert f"asset\tBank\t{expected_cash}\n" in balance
            assert run(binary, "report", db, "2026-01-01", "all") == seed_report
            assert observe(db) == 1 + 4 * (turns + 1) + closed
            turns += 1
            elapsed = time.monotonic() - start
            out.write(
                json.dumps(
                    dict(
                        utc=dt.datetime.now(dt.timezone.utc).isoformat(),
                        seconds=round(elapsed, 2),
                        day=iso,
                        turns=turns,
                        bank=expected_cash,
                        binary_sha256=digest,
                    )
                )
                + "\n"
            )
            out.flush()
            if elapsed >= args.seconds:
                break
            time.sleep(min(args.interval, args.seconds - elapsed))
            day += dt.timedelta(days=1)
    with sqlite3.connect(db) as final:
        assert final.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        assert final.execute("PRAGMA foreign_key_check").fetchall() == []
    print(
        f"{turns} simulated days, {closed} month ends, {elapsed:.1f} s, SHA-256 {digest}"
    )


if __name__ == "__main__":
    main()
