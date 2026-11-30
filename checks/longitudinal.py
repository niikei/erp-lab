"""Test an expanding ledger across reporting years using an independent monthly roll-forward."""

import argparse
import calendar
import csv
import hashlib
import io
import json
from pathlib import Path
import random
import subprocess
import tempfile
import time


def run(binary, *args):
    return subprocess.run(
        [binary, *map(str, args)],
        capture_output=True,
        text=True,
        timeout=90,
        check=True,
    ).stdout


def report(binary, db, day, name):
    return list(
        csv.DictReader(
            io.StringIO(run(binary, "report", db, day, name)), delimiter="\t"
        )
    )


def month_at(index):
    year, month0 = divmod(index, 12)
    year += 2026
    month = month0 + 1
    period = f"{year:04}-{month:02}"
    return period, f"{period}-{calendar.monthrange(year, month)[1]:02}"


def check(binary, folder, months, interval, seed):
    db = folder / "calendar.db"
    run(binary, "init", db)
    rng = random.Random(seed)
    cash = capital = 1000000
    earnings = 0
    previous = None
    archived = []
    started = time.monotonic()
    with (folder / "observations.jsonl").open("x") as observations:
        for index in range(months):
            period, end = month_at(index)
            prefix = period.replace("-", "")
            events = []

            def add(day, key, action):
                events.append(f"{period}-{day:02} {prefix}-{key} {action}")

            if index == 0:
                add(1, "CAP", f"capital {capital}")
            if index % 12 == 0:
                opening_profit = earnings
                opening_bank = cash if index > 0 else 0
            profit = 0
            if previous:
                prev, balance, kit_due, wheel_due, wheel_variance = previous
                add(1, "CASH", f"cash CITY {balance} {prev}-RES")
                add(1, "CLEAR", f"clear {prev}-RES {prefix}-CASH")
                add(2, "W-BILL", f"bill {prev}-RW {wheel_due}")
                add(2, "PAYW", f"pay {prefix}-W-BILL")
                add(2, "PAYK", f"pay {prev}-B-KIT")
                cash += balance - wheel_due - kit_due
                profit -= wheel_variance
            units = rng.randint(3, 19)
            actual_labor = units * 2000 + rng.randint(-1800, 2700)
            kit_variance = rng.randint(-400, 800)
            wheel_variance = rng.randint(-150, 450)
            price = rng.randint(21000, 33000)
            kit_due = (units + 1) * 12000 + kit_variance
            wheels = (units + 1) * 6000
            sales = units * price
            deposit = sales // 3
            add(3, "PK", f"po FRAME KIT {units + 1}")
            add(3, "PW", f"po RIMS WHEEL {2 * (units + 1)}")
            add(4, "RK", f"receive {prefix}-PK {units + 1}")
            add(4, "RW", f"receive {prefix}-PW {2 * (units + 1)}")
            add(6, "B-KIT", f"bill {prefix}-RK {kit_due}")
            add(7, "JOB", f"order {units}")
            add(8, "ISSUE", f"issue {prefix}-JOB {units}")
            add(9, "LABOR", f"labor {prefix}-JOB {units} {actual_labor}")
            add(11, "FINISH", f"finish {prefix}-JOB {units}")
            add(12, "VAR", f"settle-order {prefix}-JOB")
            add(15, "SHIP", f"ship CITY {units}")
            add(15, "INV", f"invoice {prefix}-SHIP {price}")
            add(20, "DEP", f"cash CITY {deposit} {prefix}-INV")
            add(20, "RES", f"residual {prefix}-INV {prefix}-DEP")
            events.append(f"{end} {prefix}-CLOSE close")
            file = folder / "current.erp"
            file.write_text("\n".join(events) + "\n", encoding="utf8")
            run(binary, "run", db, file)
            assert f"already posted {len(events)}" in run(binary, "run", db, file)

            profit += (
                sales - units * 20000 - (actual_labor - units * 2000) - kit_variance
            )
            cash += deposit - actual_labor
            earnings += profit
            raw = (index + 1) * 18000
            expected_assets = cash + sales - deposit + raw
            assert expected_assets == kit_due + wheels + capital + earnings
            balances = {
                r["account"]: int(r["as_of_JPY"])
                for r in report(binary, db, end, "balance")
            }
            expected = {
                "Bank": cash,
                "Trade receivables": sales - deposit,
                "Raw materials": raw,
                "Work in process": 0,
                "Finished goods": 0,
                "GR/IR clearing": wheels,
                "Trade payables": kit_due,
                "Accumulated earnings": earnings,
                "Assets": expected_assets,
                "Liabilities and equity": expected_assets,
            }
            assert all(balances[k] == v for k, v in expected.items()), (
                end,
                balances,
                expected,
            )
            income = report(binary, db, end, "income")
            assert int(income[-1]["month_to_date_JPY"]) == profit
            fiscal = {r["code"]: r for r in report(binary, db, end, "fiscal")}
            assert int(fiscal["RE-BF"]["opening_signed_JPY"]) == -opening_profit
            assert int(fiscal["1000"]["opening_signed_JPY"]) == opening_bank
            assert int(fiscal["1000"]["closing_signed_JPY"]) == cash
            assert (
                fiscal["TOTAL"]["opening_signed_JPY"]
                == fiscal["TOTAL"]["closing_signed_JPY"]
                == "0"
            )
            assert (
                fiscal["TOTAL"]["debit_turnover"] == fiscal["TOTAL"]["credit_turnover"]
            )
            outstanding = {
                r["doc"]: int(r["amount"]) for r in report(binary, db, end, "open")
            }
            assert outstanding == {
                prefix + "-RES": sales - deposit,
                prefix + "-B-KIT": -kit_due,
            }
            run(binary, "report", db, end, "audit")
            assert report(binary, db, end, "cash-bridge")[-1]["JPY"] == "0"
            # Everyone reopening an old month must see the same financials and
            # the same *identities* of outstanding invoices, across year boundaries.
            snapshot = run(binary, "report", db, end, "all")
            archived.append((end, hashlib.sha256(snapshot.encode()).hexdigest()))
            for pos in {0, max(0, index - 12), rng.randrange(index + 1)}:
                prior, checksum = archived[pos]
                assert (
                    hashlib.sha256(
                        run(binary, "report", db, prior, "all").encode()
                    ).hexdigest()
                    == checksum
                )
            observations.write(
                json.dumps(
                    dict(
                        month=end,
                        events=len(events),
                        bank=cash,
                        profit=profit,
                        assets=expected_assets,
                        elapsed_seconds=round(time.monotonic() - started, 2),
                    )
                )
                + "\n"
            )
            observations.flush()
            previous = (
                prefix,
                sales - deposit,
                kit_due,
                wheels + wheel_variance,
                wheel_variance,
            )
            if index + 1 < months and interval:
                time.sleep(interval)
    print(
        f"{months} monthly closes, {archived[0][0]} through {archived[-1][0]}, seed {seed}"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--months", type=int, default=6)
    parser.add_argument("--interval", type=float, default=0)
    parser.add_argument("--seed", type=int, default=17821)
    parser.add_argument(
        "--output", type=Path, help="new directory; otherwise use a temporary one"
    )
    args = parser.parse_args()
    if not 1 <= args.months <= 1000 or args.interval < 0:
        parser.error("use 1..1000 months and a nonnegative interval")
    with tempfile.TemporaryDirectory() as tmp:
        folder = args.output.resolve() if args.output else Path(tmp)
        if args.output:
            folder.mkdir(parents=True, exist_ok=False)
        binary = folder / "erp"
        binary.write_bytes(args.binary.read_bytes())
        binary.chmod(0o700)
        print(
            "Test executable SHA-256",
            hashlib.sha256(binary.read_bytes()).hexdigest(),
            flush=True,
        )
        check(binary, folder, args.months, args.interval, args.seed)


if __name__ == "__main__":
    main()
