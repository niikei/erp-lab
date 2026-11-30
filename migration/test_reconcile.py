"""Exercise the exported ledger and a separately authored legacy reconciliation."""

import contextlib
import io
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unittest

from reconcile import ROOT, compare, load


class CutoverTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.db = self.folder / "target.db"
        self.binary = ROOT / "target/debug/erp"
        self.source = self.folder / "source.json"
        self.mapping = self.folder / "mapping.json"
        for path, name in [(self.source, "legacy"), (self.mapping, "mapping")]:
            path.write_bytes((ROOT / f"migration/{name}.json").read_bytes())
        for args in [("init", self.db), ("run", self.db, ROOT / "cases/cutover.erp")]:
            subprocess.check_output([self.binary, *args])

    def check(self):
        output = io.StringIO()
        before = self.db.read_bytes()
        with contextlib.redirect_stdout(output):
            code = compare(self.db, self.source, self.mapping, self.binary)
        self.assertEqual(before, self.db.read_bytes())
        return code, output.getvalue()

    def test_after_april_payment_march_reconciles(self):
        self.assertEqual(self.check()[0], 0)
        april = json.loads(
            subprocess.check_output(
                [self.binary, "cutover-export", self.db, "2026-04-07"]
            )
        )
        self.assertEqual(
            {x["document"] for x in april["items"]}, {"A-R2", "A-R3", "B-V2"}
        )

    def test_net_and_party_agree_while_documents_are_swapped(self):
        self.mapping.write_bytes((ROOT / "migration/review-mapping.json").read_bytes())
        code, text = self.check()
        self.assertEqual(code, 1)
        self.assertRegex(text, r"gl\s+\d+ field checks\s+0 differences")
        self.assertRegex(text, r"partner\s+\d+ field checks\s+0 differences")
        self.assertRegex(text, r"item\s+42 field checks\s+6 differences")
        self.assertIn("A-R1\tdue\t2026-04-25\t2026-04-05", text)

    def test_missing_on_either_side_and_source_control(self):
        source = load(self.source)
        source["items"] = source["items"][1:]
        self.source.write_text(json.dumps(source))
        code, text = self.check()
        self.assertEqual(code, 1)
        self.assertIn("source\t1100\tsigned_jpy\t41000\t21000", text)
        self.assertIn("item\tA-R1\tpresent\tfalse\ttrue", text)
        mapping = load(self.mapping)
        mapping["documents"][1]["target"] = "MISSING"
        self.mapping.write_text(json.dumps(mapping))
        self.assertIn("item\tMISSING\tpresent\ttrue\tfalse", self.check()[1])

    def test_ambiguous_and_unmapped_and_incompatible_scope_fail(self):
        correct = load(self.mapping)
        for bad in ["duplicate", "missing", "overlap", "unknown"]:
            mapping = load(self.mapping)
            if bad == "duplicate":
                mapping["parties"].append(mapping["parties"][0])
            if bad == "missing":
                mapping["accounts"].pop()
            if bad == "overlap":
                mapping["documents"][0]["target"] = mapping["documents"][1]["target"]
            if bad == "unknown":
                mapping["accounts"][0]["target"] = "9999"
            self.mapping.write_text(json.dumps(mapping))
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.check()
            self.mapping.write_text(json.dumps(correct))
        source = load(self.source)
        source["currency"] = "USD"
        self.source.write_text(json.dumps(source))
        with self.assertRaisesRegex(ValueError, "scope differs"):
            self.check()

    def test_many_legacy_accounts_can_map_to_one_target(self):
        source, mapping = load(self.source), load(self.mapping)
        source["balances"][0]["debit"] -= 2000
        source["balances"].append(dict(account="B02", debit=2000, credit=0))
        mapping["accounts"].append(dict(legacy="B02", target="1000"))
        self.source.write_text(json.dumps(source))
        self.mapping.write_text(json.dumps(mapping))
        self.assertEqual(self.check()[0], 0)

    def test_extract_reads_control_account_and_does_not_double_count_extension(self):
        workbook = self.folder / "parallel.db"
        for args in [
            ("init", workbook),
            ("run", workbook, ROOT / "cases/management-ledger.erp"),
        ]:
            subprocess.check_output([self.binary, *args])
        result = json.loads(
            subprocess.check_output(
                [self.binary, "cutover-export", workbook, "2026-11-30"]
            )
        )
        self.assertEqual(result["ledger"], "0L")
        self.assertEqual(
            next(r["signed_jpy"] for r in result["balances"] if r["account"] == "2400"),
            0,
        )
        with sqlite3.connect(workbook) as db:
            self.assertEqual(
                db.execute(
                    "SELECT sum(l.amount) FROM ledger_lines l JOIN documents d ON d.id=l.doc WHERE l.ledger='MG' AND l.account='2400' AND d.day<='2026-11-30'"
                ).fetchone(),
                (-7500,),
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
