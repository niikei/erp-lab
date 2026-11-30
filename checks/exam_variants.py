"""Solve independently seeded year-end exams and challenge a balanced but mispriced receipt."""

import argparse
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP
import hashlib
from pathlib import Path
import sqlite3
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "exam"))
from grade import erp, readonly, snapshot_of
from year_end import Case, assess


def grade(case, binary, path):
    before = hashlib.sha256(path.read_bytes()).digest()
    with snapshot_of(path) as staged, readonly(staged) as reader:
        results = [
            points
            for points, _total, _title, _reason in assess(case, binary, reader, staged)
        ]
    assert hashlib.sha256(path.read_bytes()).digest() == before
    return results


def verify_money(db, case):
    # The evidence yields the bank balance without reading any of the AP clearing relations.
    face = Decimal(case.invoice_net)
    tax = (face * Decimal("0.075")).quantize(Decimal(1), rounding=ROUND_HALF_UP)
    january_bank = (
        500000 - face - tax - case.cost - case.power_bill + case.usd * case.payment_rate
    )

    def balance(day, code):
        return db.execute(
            "SELECT coalesce(sum(l.amount),0) FROM lines l JOIN documents d ON d.id=l.doc WHERE d.day<=? AND l.account=?",
            (day, code),
        ).fetchone()[0]

    assert balance("2026-12-31", "1000") == 500000
    assert balance("2027-01-31", "1000") == january_bank
    assert (
        balance("2026-12-31", "2100")
        == balance("2027-01-31", "2100")
        == -2 * case.price
    )
    for day, months in [("2026-12-31", 1), ("2027-01-31", 2)]:
        cumulative = (months * Decimal(case.cost - case.salvage) / case.life).quantize(
            Decimal(1), rounding=ROUND_DOWN
        )
        assert -balance(day, "1310") == cumulative


def exercise(input):
    seed, binary, challenge = input
    case = Case.generate(seed)
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        db = folder / "student.db"
        script = folder / "records.erp"
        erp(binary, "init", db)
        script.write_text("\n".join(case.starter()))
        erp(binary, "run", db, script)
        wrong = folder / "other.db"
        if challenge:
            with readonly(db) as src, sqlite3.connect(wrong) as dst:
                src.backup(dst)
        solution = "\n".join(case.solution())
        script.write_text(solution)
        erp(binary, "run", db, script)
        with readonly(db) as reader:
            verify_money(reader, case)
        assert grade(case, binary, db) == [20, 15, 15, 15, 15, 20], seed
        if challenge:
            script.write_text(
                solution.replace(
                    f"fx-receipt EXPORT {case.payment_rate}",
                    f"fx-receipt EXPORT {case.payment_rate + 1}",
                )
            )
            erp(binary, "run", wrong, script)
            erp(binary, "report", wrong, "2027-01-31", "audit")
            assert grade(case, binary, wrong) == [20, 15, 0, 15, 15, 0], seed
    return case.life, case.power_bill > case.power_estimate, bool(challenge)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("binary", type=Path)
    p.add_argument("--variants", type=int, default=32)
    p.add_argument("--workers", type=int, default=2)
    a = p.parse_args()
    if not 2 <= a.variants <= 100000 or not 1 <= a.workers <= 16:
        p.error("invalid variant or worker count")
    # Include both endpoints accepted by the public seed URL.
    seeds = [*range(1, a.variants), 2147483647]
    with ProcessPoolExecutor(a.workers) as pool:
        observations = list(
            pool.map(
                exercise,
                [(s, a.binary.resolve(), i % 8 == 0) for i, s in enumerate(seeds)],
                chunksize=4,
            )
        )
    print(
        f"{len(observations)} solved variants at 100/100. {sum(v[2] for v in observations)} balanced one-yen rate errors at 65/100."
    )
    print("Useful lives:", dict(sorted(Counter(v[0] for v in observations).items())))
    print("Power bill above estimate:", sum(v[1] for v in observations))
