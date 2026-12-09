"""Open one of the independent FI exercise ledgers, or list them."""

import argparse
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
CASES = ROOT / "cases"
PREREQUISITES = {
    "month-two": ["month-one"],
    "wrong-customer": ["month-one"],
    "correct-customer": ["month-one", "wrong-customer"],
    "wrong-clearing": ["month-one"],
    "reset-clearing": ["month-one", "wrong-clearing"],
}
TITLES = {
    "month-one": "4月の製造と決算",
    "month-two": "4月の製造と5月の入出金",
    "wrong-customer": "入金先を誤った帳簿",
    "correct-customer": "得意先を訂正した帳簿",
    "wrong-clearing": "同額の別請求を消し込んだ帳簿",
    "reset-clearing": "誤消込の取消と正しい再消込",
    "supplier-advance": "仕入先前払金の請求・支払・充当・返金",
    "gl-clearing": "入庫・請求と総勘定元帳の消込日",
    "grir-maintenance": "同額二件の GR/IR・整備・翌月取消",
    "pool-interest": "貸付元本の一部返済・利率改定・利息決済",
    "journal-review": "仕訳の申請・差戻し・締め後の転記",
    "partner-history": "月末の顧客明細と消込履歴",
    "cash-matching": "入金の消込候補と送金通知",
    "negative-posting": "標準取消とマイナス転記の取引高",
    "payment-dates": "請求日・入金日・消込日",
    "finance-desk": "経理デスクの支払保留と銀行照合",
    "payment-differences": "貸方票と早期支払割引",
    "payment-run": "仕入先の支払提案と実行",
    "dunning": "督促提案と通知",
    "bank-file-books": "銀行明細 XML を待つ帳簿",
    "foreign-currency": "USD 債権の評価と決済",
    "equipment": "設備の取得・償却・売却",
    "invoice-tax": "税込・税抜の請求と税額の調整",
    "partial-invoices": "分割請求と入荷照合",
    "production-variance": "製造指図ごとの原価差異",
    "month-end-wip": "月末の仕掛品評価",
    "plant-services": "共通電力費の配賦と検針値による訂正",
    "distribution-rounding": "配賦の端数と一円の逆転",
    "new-year-close": "年をまたぐ未払費用と期間損益",
    "bank-presentation": "預金と借越の表示",
    "management-ledger": "基礎元帳と管理調整",
    "cutover": "移行基準日の残高と未消込明細",
}


def prepare(binary, folder, case):
    folder.mkdir(parents=True, exist_ok=True)
    db = folder / (case + ".db")
    subprocess.run([binary, "init", db], check=True)
    for source in [*PREREQUISITES.get(case, []), case]:
        subprocess.run([binary, "run", db, CASES / (source + ".erp")], check=True)
    return db


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", nargs="?", choices=TITLES)
    parser.add_argument(
        "--port",
        type=int,
        default=0,
        help="loopback port (default: automatically assigned)",
    )
    parser.add_argument(
        "--prepare-only",
        action="store_true",
        help="prepare or resume this ledger without starting a server",
    )
    args = parser.parse_args()
    if not args.case:
        for key, title in TITLES.items():
            print(f"{key:24s}  {title}")
    else:
        if not 0 <= args.port <= 65535:
            parser.error("port must be between 0 and 65535")
        subprocess.run(
            ["cargo", "build", "--locked", "--bin", "erp"], cwd=ROOT, check=True
        )
        binary = ROOT / "target/debug/erp"
        db = prepare(binary, ROOT / ".lab/cases", args.case)
        print(f"{TITLES[args.case]}  ·  {db}", flush=True)
        if not args.prepare_only:
            os.execl(binary, str(binary), "serve", str(db), str(args.port))
