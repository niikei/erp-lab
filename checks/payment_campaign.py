"""Race two copies of a reviewed supplier payment run and observe whole commits."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import datetime as dt
import json
from pathlib import Path
import random
import shutil
import sqlite3
import subprocess
import threading
import time


def run(binary, *args):
    return subprocess.check_output([binary, *map(str, args)], text=True, timeout=30)


def month_date(i, day):
    year, month = divmod(i, 12)
    return dt.date(2026 + year, month + 1, day).isoformat()


def watch(db, prefix, gate, done):
    with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as reader:
        gate.wait()
        snapshots = 0
        while True:
            # One read transaction must see all three generated payment documents,
            # the entire settlement relation and both sides of each posting together.
            state = reader.execute(
                """
              SELECT (SELECT count(*) FROM payment_runs WHERE doc=?1),
                (SELECT count(*) FROM payment_run_entries WHERE run=?1),
                (SELECT count(*) FROM lines l JOIN payment_run_entries e
                  ON e.payment=l.doc WHERE e.run=?1),
                (SELECT count(*) FROM cleared_items c JOIN payment_run_entries e
                  ON e.payment=c.clearing WHERE e.run=?1),
                (SELECT coalesce(sum(l.amount),0) FROM lines l JOIN payment_run_entries e
                  ON e.payment=l.doc WHERE e.run=?1)
            """,
                (prefix,),
            ).fetchone()
            assert state in [(0, 0, 0, 0, 0), (1, 3, 5, 7, 0)], state
            snapshots += 1
            if done.is_set():
                # A failed writer also signals completion; do not wait forever.
                final = reader.execute(
                    "SELECT count(*) FROM payment_run_entries WHERE run=?", (prefix,)
                ).fetchone()
                assert final == (3,), final
                return snapshots
            done.wait(0.005)


def race(binary, db, day, prefix, proposal):
    gate = threading.Barrier(5, timeout=15)
    done = threading.Event()

    def writer():
        gate.wait()
        return run(binary, "post", db, day, prefix, "pay-run", proposal).strip()

    with ThreadPoolExecutor(5) as pool:
        readers = [pool.submit(watch, db, prefix, gate, done) for _ in range(3)]
        writers = [pool.submit(writer) for _ in range(2)]
        try:
            assert sorted(w.result() for w in writers) == ["already posted", "posted"]
        finally:
            done.set()
        return sum(r.result() for r in readers)


def exercise(executable, folder, months, interval, seed):
    folder.mkdir(parents=True, exist_ok=False)
    binary = folder / "erp"
    shutil.copy2(executable, binary)
    db = folder / "payments.db"
    run(binary, "init", db)
    cash = 800_000_000
    run(binary, "post", db, "2026-01-01", "CAP", "capital", cash)
    rng = random.Random(seed)
    total_reads = 0
    began = time.monotonic()
    with (folder / "observations.jsonl").open("x") as out:
        for i in range(months):
            start, day = month_date(i, 1), month_date(i, 10)
            next_day, later = month_date(i, 20), month_date(i, 25)
            prefix = day[:7].replace("-", "") + "-"
            due, discounted, credit, offset = (
                rng.randrange(a, b)
                for a, b in [(3000, 80000), (10000, 220000), (10, 2000), (50, 4000)]
            )
            # A current rate of 2% on the remaining gross claim expires on day 11.
            net = discounted - credit
            discount = (net * 2 + 50) // 100
            amount = due + net - discount
            journal = [
                f"{start} {prefix}A ap-invoice RIM {prefix}A {start} {day} {due}",
                f"{start} {prefix}B ap-invoice RIM {prefix}B {start} {later} {discounted}",
                f"{start} {prefix}C ap-invoice RIM {prefix}C {start} {later} {offset}",
                f"{start} {prefix}TERMS terms {prefix}B {start} 10 200",
                f"{start} {prefix}CN credit-note {prefix}B {prefix}CN {start} {credit}",
                f"{start} {prefix}OFF credit-note {prefix}C {prefix}OFF {start} {offset}",
                f"{day} {prefix}PLAN pay-propose RIM {next_day}",
            ]
            script = folder / "current.erp"
            script.write_text("\n".join(journal) + "\n")
            run(binary, "run", db, script)
            total_reads += race(binary, db, day, prefix + "RUN", prefix + "PLAN")
            assert len(run(binary, "report", db, day, "open").splitlines()) == 1
            cash -= amount
            with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as check:
                assert check.execute(
                    "SELECT sum(amount) FROM lines WHERE account='1000'"
                ).fetchone() == (cash,)
                assert check.execute(
                    "SELECT count(*) FROM payment_run_entries"
                ).fetchone() == (3 * (i + 1),)
            first_next = dt.date.fromisoformat(month_date(i + 1, 1))
            last = (first_next - dt.timedelta(days=1)).isoformat()
            run(binary, "post", db, last, prefix + "CLOSE", "close")
            assert (
                run(
                    binary, "post", db, day, prefix + "RUN", "pay-run", prefix + "PLAN"
                ).strip()
                == "already posted"
            )
            out.write(
                json.dumps(
                    dict(
                        month=last,
                        bank=cash,
                        paid=amount,
                        reader_snapshots=total_reads,
                        elapsed_seconds=round(time.monotonic() - began, 2),
                    )
                )
                + "\n"
            )
            out.flush()
            if interval and i + 1 < months:
                time.sleep(interval)
    with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as check:
        assert check.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        assert not check.execute("PRAGMA foreign_key_check").fetchall()
        assert check.execute("SELECT count(*) FROM documents").fetchone() == (
            1 + months * 12,
        )
    print(
        f"{months} accounting periods, {months * 3} payment documents, {total_reads} concurrent read snapshots, final bank {cash} JPY."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("executable", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--months", type=int, default=3)
    parser.add_argument("--interval", type=float, default=0)
    parser.add_argument("--seed", type=int, default=47081)
    args = parser.parse_args()
    if not 1 <= args.months <= 1000 or args.interval < 0:
        parser.error("invalid run length or interval")
    exercise(
        args.executable, args.output.resolve(), args.months, args.interval, args.seed
    )
