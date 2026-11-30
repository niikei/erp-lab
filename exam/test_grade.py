"""Exercise the published grading entry point using real learner databases."""

import hashlib
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from grade import DEFAULT_ERP, EXAM, erp


class PracticumTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.binary = Path(os.environ.get("ERP_BIN", str(DEFAULT_ERP))).resolve()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.db = self.folder / "learner #1.db"
        erp(self.binary, "init", self.db)
        erp(self.binary, "run", self.db, EXAM / "starter.erp")
        self.solution = (EXAM / "answers" / "solution.erp").read_text(encoding="utf-8")

    def submit(self, solution):
        self.script = self.folder / "october.erp"
        self.script.write_text(solution, encoding="utf-8")
        erp(self.binary, "run", self.db, self.script)

    def assert_score(self, score):
        before = hashlib.sha256(self.db.read_bytes()).digest()
        sidecars = set(self.folder.iterdir())
        result = subprocess.run(
            [
                sys.executable,
                str(EXAM / "grade.py"),
                str(self.db),
                "--erp",
                str(self.binary),
            ],
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(
            result.returncode, 0 if score == 100 else 1, result.stderr + result.stdout
        )
        self.assertEqual(result.stdout.splitlines()[-1], f"{score}/100", result.stdout)
        self.assertEqual(before, hashlib.sha256(self.db.read_bytes()).digest())
        self.assertEqual(sidecars, set(self.folder.iterdir()))
        return result.stdout

    def test_seed_only(self):
        self.assert_score(15)

    def test_solution_with_freely_chosen_ids(self):
        # Change every new ID throughout the answer. Reorder independent same-day events.
        ids = {
            line.split()[1]: f"learner-{n}"
            for n, line in enumerate(self.solution.splitlines())
        }
        lines = [
            " ".join(ids.get(word, word) for word in line.split())
            for line in self.solution.splitlines()
        ]
        lines[:3] = [lines[1], lines[2], lines[0]]
        self.submit("\n".join(lines))
        self.assert_score(100)

    def test_negative_reversal_corrects_the_same_duplicate(self):
        self.submit(
            self.solution.replace("reverse FEE-82", "negative-reverse FEE-82 DUPLICATE")
        )
        self.assert_score(100)

    def test_model_solution(self):
        self.submit(self.solution)
        self.assert_score(100)

    def test_balanced_but_wrong_match(self):
        # Keep October financial statements identical while assigning both remittances
        # to the other same-value invoice. Both commands pass the ERP's accounting checks.
        wrong = (
            self.solution.replace("INV-427", "SWAP")
            .replace("INV-411", "INV-427")
            .replace("SWAP", "INV-411")
        )
        self.submit(wrong)
        report = self.assert_score(65)
        self.assertIn("10/10  10月の財務諸表", report)

    def test_missing_close(self):
        self.submit("\n".join(self.solution.splitlines()[:-1]))
        self.assert_score(90)

    def test_earlier_schema_is_graded_without_changing_submission(self):
        self.submit(self.solution)
        with sqlite3.connect(self.db) as db:
            db.execute("DROP VIEW posting_figures")
            for table in (
                "distribution_receivers",
                "center_distributions",
                "center_assignments",
                "cost_centers",
                "bank_statement_rows",
                "bank_statements",
                "payment_run_entries",
                "payment_runs",
                "payment_proposal_rows",
                "payment_proposals",
                "dunning_notices",
                "dunning_rows",
                "dunning_proposals",
                "dunning_controls",
            ):
                db.execute(f"DROP TABLE {table}")
            db.execute("PRAGMA user_version=13")
        self.assert_score(100)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone(), (13,))

    def test_replay_detects_spurious_provenance(self):
        self.submit(self.solution)
        with sqlite3.connect(self.db) as db:
            db.execute("INSERT INTO links VALUES ('M-PAY','SH-411')")
        report = self.assert_score(90)
        self.assertIn("links", report)

    def test_missing_submission_does_not_create_file(self):
        path = self.folder / "missing.db"
        reply = subprocess.run(
            [
                sys.executable,
                str(EXAM / "grade.py"),
                str(path),
                "--erp",
                str(self.binary),
            ],
            capture_output=True,
            check=False,
        )
        self.assertEqual(reply.returncode, 2)
        self.assertFalse(path.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
