"""Distinguish a usable backup, a posted payment, and a bank-reconciled recovery."""

import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from grade import DEFAULT_ERP, EXAM, erp


class RecoveryTest(unittest.TestCase):
    def test_partial_recovery_then_retry(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / "restore"

            def action(name, code=0):
                reply = subprocess.run(
                    [sys.executable, EXAM / "recovery.py", name, folder],
                    text=True,
                    capture_output=True,
                    timeout=30,
                )
                self.assertEqual(reply.returncode, code, reply)
                return reply.stdout

            action("prepare")
            snapshot = folder / "backup.db"
            original = hashlib.sha256(snapshot.read_bytes()).digest()
            action("restore")
            ledger = folder / "ledger.db"
            self.assertEqual(action("accept", 1).count("PASS  "), 1)
            erp(DEFAULT_ERP, "post", ledger, "2026-04-10", "RUN", "pay-run", "PLAN")
            partial = action("accept", 1)
            self.assertIn("PASS  Book bank", partial)
            self.assertIn("FAIL  Bank reference", partial)
            # The restore's exclusive destination protects the recovered work.
            action("restore", 1)
            requests = folder / "requests.erp"
            self.assertEqual(
                erp(DEFAULT_ERP, "run", ledger, requests).strip(),
                "posted 2, already posted 1",
            )
            self.assertEqual(
                erp(DEFAULT_ERP, "run", ledger, requests).strip(),
                "posted 0, already posted 3",
            )
            self.assertEqual(action("accept").count("PASS  "), 6)
            self.assertEqual(hashlib.sha256(snapshot.read_bytes()).digest(), original)


if __name__ == "__main__":
    unittest.main()
