"""Check every case at its original posting dates, then again after later postings."""

import argparse
from collections import Counter
from difflib import unified_diff
import hashlib
from itertools import groupby
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from case import CASES, PREREQUISITES, TITLES, prepare


# Posting a later document can change what the *current* open-item list shows.
# Every report below accepts a key date and should reproduce the earlier view.
REPORTS = (
    "trial posting-figures income balance fiscal carryforward fsv fsv-map ledger-bridge cash-bridge "
    "gl-items gl-clear-proposal grir-position grir-maintenance pool-rates pool-interest posting-periods journal-verification open partner-items cash-matches aging terms advances advance-requests paylist payment-history payment-evidence dunning dunning-history bank bank-files "
    "stock orders costing center-actuals center-lines distribution purchases purchase-history invoice-check "
    "grir assets fx accruals tax tax-summary close-review journal audit"
).split()


def cli(binary, *args):
    return subprocess.check_output([binary, *map(str, args)], text=True, timeout=60)


def exercise(binary, selected, manifest_path=None):
    manifest = {}
    totals = Counter()
    failures = []
    for case in selected:
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            db = folder / "daily.db"
            rows = []
            for name in [*PREREQUISITES.get(case, []), case]:
                rows += [
                    line
                    for line in (CASES / (name + ".erp")).read_text().splitlines()
                    if line.strip() and not line.startswith("#")
                ]
            cli(binary, "init", db)
            before = {}
            for day, events in groupby(rows, key=lambda row: row.split()[0]):
                events = list(events)
                batch = folder / "day.erp"
                batch.write_text("\n".join(events) + "\n")
                cli(binary, "run", db, batch)
                for name in REPORTS:
                    before[(day, "report", name)] = cli(binary, "report", db, day, name)
                for name in (
                    "trial",
                    "income",
                    "balance",
                    "fiscal",
                    "fsv",
                    "journal",
                    "posting-figures",
                ):
                    before[(day, "management", name)] = cli(
                        binary, "report", db, day, name, "MG"
                    )
                for event in events:
                    doc = event.split()[1]
                    before[(day, "trace", doc)] = cli(binary, "trace", db, doc, day)
            if manifest_path:
                manifest[case] = [
                    [
                        day,
                        action,
                        name,
                        hashlib.sha256(result.rstrip("\n").encode()).hexdigest(),
                    ]
                    for (day, action, name), result in before.items()
                ]
            # Prepare through the same case selection the learner uses; each case
            # has its own DB. A second launch must preserve additional work.
            ready = prepare(binary, folder, case)
            for (day, action, name), original in before.items():
                if action == "trace":
                    args = ["trace", ready, name, day]
                elif action == "management":
                    args = ["report", ready, day, name, "MG"]
                else:
                    args = ["report", ready, day, name]
                after = cli(binary, *args)
                totals[action] += 1
                if after != original:
                    failures.append((case, day, action, name))
                    if len(failures) <= 12:
                        print(f"{case} {day} {action} {name}", file=sys.stderr)
                        print(
                            "".join(
                                unified_diff(
                                    original.splitlines(True),
                                    after.splitlines(True),
                                    fromfile="at the time",
                                    tofile="after later postings",
                                )
                            )[:1600],
                            file=sys.stderr,
                        )
            newday = "2099-01-01"
            cli(binary, "post", ready, newday, "LATER", "expense", "137")
            prepare(binary, folder, case)
            assert "LATER" in cli(binary, "trace", ready, "LATER", newday)
            print(f"Checked {case}: {len(before)} dated reports and traces", flush=True)
    print(
        f"{len(selected)} case ledgers; {dict(totals)}; {len(failures)} differences.",
        flush=True,
    )
    if failures:
        for problem, count in Counter(
            (case, name) for case, _, _, name in failures
        ).items():
            print(*problem, count, file=sys.stderr)
        return False
    if manifest_path:
        manifest_path.write_text(json.dumps(manifest, separators=(",", ":")) + "\n")
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--case", choices=TITLES, action="append")
    parser.add_argument(
        "--manifest",
        type=Path,
        help="write native report and trace digests for browser parity checks",
    )
    args = parser.parse_args()
    assert set(TITLES) == {p.stem for p in CASES.glob("*.erp")}
    sys.exit(
        0
        if exercise(args.binary.resolve(), args.case or list(TITLES), args.manifest)
        else 1
    )
