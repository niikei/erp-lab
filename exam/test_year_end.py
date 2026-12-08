"""Grade unseen numeric variants, arbitrary document IDs and balanced mistakes."""

import contextlib
from hashlib import sha256
import io
from pathlib import Path
import tempfile
import unittest

from grade import DEFAULT_ERP, EvidenceError, erp, readonly, snapshot_of
from year_end import Case, assess, start


class YearEndTests(unittest.TestCase):
    def test_displayed_evidence_dates_match_ledger_days(self):
        case = Case.generate(7)
        displayed = {
            day for row in case.evidence_rows() for day in row["date"].split("、")
        }
        posted = {line.split()[0] for line in case.starter() + case.solution()}
        self.assertTrue(displayed <= posted)
        self.assertTrue({"2026-12-31", "2027-01-01", "2027-01-31"} <= displayed)

    def marks(self, folder, case):
        original = folder / "ledger.db"
        before = sha256(original.read_bytes()).digest()
        with snapshot_of(original) as path, readonly(path) as db:
            marks = assess(case, DEFAULT_ERP, db, path)
        self.assertEqual(before, sha256(original.read_bytes()).digest())
        return [m[0] for m in marks]

    def test_different_vouchers_and_learner_number_ranges(self):
        for seed in (7, 43, 12345):
            with self.subTest(seed=seed), tempfile.TemporaryDirectory() as tmp:
                c = Case.generate(seed)
                folder = Path(tmp) / "year close"
                with contextlib.redirect_stdout(io.StringIO()):
                    start(folder, c, DEFAULT_ERP)
                with self.assertRaises(EvidenceError):
                    start(folder, c, DEFAULT_ERP)
                self.assertLess(sum(self.marks(folder, c)), 100)
                answers = c.solution()
                ids = {row.split()[1]: f"FI-{i:04}" for i, row in enumerate(answers)}
                answers = [
                    " ".join(ids.get(word, word) for word in row.split())
                    for row in answers
                ]
                answers[1:4] = reversed(answers[1:4])
                script = Path(tmp) / "answer.erp"
                script.write_text("\n".join(answers), encoding="utf-8")
                erp(DEFAULT_ERP, "run", folder / "ledger.db", script)
                self.assertEqual(sum(self.marks(folder, c)), 100)

    def test_wrong_settlement_rate_reconciles_but_fails_evidence_and_year(self):
        with tempfile.TemporaryDirectory() as tmp:
            c = Case.generate(83)
            folder = Path(tmp) / "variant"
            with contextlib.redirect_stdout(io.StringIO()):
                start(folder, c, DEFAULT_ERP)
            solution = "\n".join(c.solution()).replace(
                f"fx-receipt EXPORT {c.payment_rate}",
                f"fx-receipt EXPORT {c.payment_rate + 1}",
            )
            script = Path(tmp) / "answer.erp"
            script.write_text(solution, encoding="utf-8")
            erp(DEFAULT_ERP, "run", folder / "ledger.db", script)
            erp(DEFAULT_ERP, "report", folder / "ledger.db", "2027-01-31", "audit")
            self.assertEqual(self.marks(folder, c), [20, 15, 0, 15, 15, 0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
