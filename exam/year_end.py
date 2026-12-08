"""Generate and grade an independent year-end FI practicum from original vouchers."""

import argparse
from collections import Counter
from dataclasses import asdict, dataclass
import json
from pathlib import Path
import random
import sqlite3
import sys
import tempfile

from grade import (
    DEFAULT_ERP,
    EvidenceError,
    Submission,
    erp,
    readonly,
    require,
    snapshot_of,
    verify_replay,
)

DEC = "2026-12-31"
JAN = "2027-01-31"


@dataclass(frozen=True)
class Case:
    seed: int
    price: int
    invoice_net: int
    cost: int
    salvage: int
    life: int
    usd: int
    closing_rate: int
    payment_rate: int
    power_estimate: int
    power_bill: int

    @classmethod
    def generate(cls, seed):
        rnd = random.Random(seed)
        price = rnd.randint(3001, 3489)
        # Four billed wheels exceed the five-percent upper limit even after rounding.
        expense = rnd.randrange(11200, 15400)
        return cls(
            seed,
            price,
            4 * price + price // 4,
            rnd.randint(15101, 24999),
            rnd.randint(110, 390),
            rnd.choice([5, 7, 11]),
            rnd.randint(201, 749),
            rnd.randint(148, 155),
            rnd.randint(141, 146),
            expense,
            expense + rnd.choice([-1, 1]) * rnd.randint(101, 742),
        )

    @property
    def tax(self):
        # 7.5% = 3/40, rounded to the nearest whole yen.
        return (3 * self.invoice_net + 20) // 40

    @property
    def gross(self):
        return self.invoice_net + self.tax

    def starter(self):
        return [
            "2026-12-01 OPEN capital 500000",
            f"2026-12-03 PO po RIMS WHEEL 10 {self.price} 500",
            "2026-12-05 DOCK receive PO 6",
            f"2026-12-08 EQUIP acquire GAGE TOOLS D-08 2026-12-08 2027-01-19 {self.cost} {self.salvage} {self.life} 2026-12",
            f"2026-12-10 EXPORT fx-invoice CROWN X-10 2026-12-10 2027-01-15 {self.usd * 100} 140",
        ]

    def solution(self):
        return [
            f"2026-12-20 PART bill-part DOCK 4 {self.invoice_net} 2027-01-10 I75 NET",
            f"{DEC} POWER accrue GRID DEC-POWER {self.power_estimate} 2027-01-01",
            f"{DEC} VALUE fx-value EXPORT {self.closing_rate}",
            f"{DEC} DEP1 depreciate GAGE",
            f"{DEC} DEC-END close",
            "2027-01-01 BACK reverse-accrual POWER",
            f"2027-01-04 ACTUAL ap-invoice GRID E-04 2026-12-31 2027-01-20 {self.power_bill}",
            "2027-01-04 CORRESP match-accrual POWER ACTUAL",
            "2027-01-08 APPROVED release PART R-08",
            "2027-01-10 PAID pay PART",
            f"2027-01-15 FXBANK fx-receipt EXPORT {self.payment_rate}",
            "2027-01-19 PAID-AA pay EQUIP",
            "2027-01-20 PAID-PW pay ACTUAL",
            f"{JAN} DEP2 depreciate GAGE",
            f"{JAN} JAN-END close",
        ]

    def evidence_rows(self):
        return [
            dict(
                date="2026-12-03、2026-12-05",
                issuer="発注書 PO、荷受票 DOCK",
                note=f"車輪十個を単価 {self.price:,} 円で発注。六個を受領した。標準単価は 3,000 円。税抜請求価格が発注額を 5% 超過したとき支払を保留する。",
            ),
            dict(
                date="2026-12-08",
                issuer="資産台帳 EQUIP",
                note=f"管理部の測定器 GAGE は取得 {self.cost:,} 円、残存 {self.salvage:,} 円、耐用 {self.life} か月。12月使用開始、各月末に定額償却する。累計額の円未満を切り捨てる。",
            ),
            dict(
                date="2026-12-10",
                issuer="得意先請求 EXPORT",
                note=f"点検役務 {self.usd:,} USD、請求時 140 JPY/USD。",
            ),
            dict(
                date="2026-12-20",
                issuer="RIMS の納品請求書",
                note=f"DOCK のうち四個に対し、本体 {self.invoice_net:,} 円。控除可能な税は 7.5% で、税抜の伝票合計に一度適用し一円単位に四捨五入する。支払期日 2027-01-10。発注価格との差について購買に照会中。",
            ),
            dict(
                date="2026-12-31",
                issuer="GRID の検針票 DEC-POWER",
                note=f"12月に消費した電力を {self.power_estimate:,} 円と見積もる。戻入予定日は 2027-01-01。税の対象から除く設例。",
            ),
            dict(
                date="2026-12-31",
                issuer="為替レート表・締め指示",
                note=f"EXPORT は全額が未回収。期末レートは {self.closing_rate} JPY/USD。測定器の初月償却と未払費用の認識を済ませ、12月を締めよ。",
            ),
            dict(
                date="2027-01-01、2027-01-04",
                issuer="GRID 請求 E-04",
                note=f"見積りを予定日に戻す。2027-01-04に受領した2026-12-31付請求は {self.power_bill:,} 円、期日 2027-01-20。確定請求と検針票を2027-01-04に照合する。",
            ),
            dict(
                date="2027-01-08、2027-01-10",
                issuer="購買承認 R-08・出金票",
                note="RIMS の価格修正を承認した。理由コード R-08 で解除する。期日に税込全額を送金した。",
            ),
            dict(
                date="2027-01-15",
                issuer="銀行の外貨入金通知",
                note=f"CROWN が全額を USD で支払った。決済レート {self.payment_rate} JPY/USD。手数料は零。",
            ),
            dict(
                date="2027-01-19、2027-01-20",
                issuer="出金票",
                note="それぞれ TOOLS の設備代金、GRID の確定請求を支払った。",
            ),
            dict(
                date="2027-01-31",
                issuer="経理主任の締め指示",
                note="GAGE の二か月目の償却後、1月を締めよ。未入荷四個と入荷済み未請求二個は翌月への引継ぎとする。",
            ),
        ]

    def worksheet(self):
        return dict(
            title=f"年度決算の実技試験・演習 {self.seed}",
            year_seed=self.seed,
            events="\n".join(self.starter()),
            evidence=self.evidence_rows(),
        )

    def evidence(self):
        rows = "\n".join(
            f"| {r['date']} | {r['issuer']} | {r['note']} |"
            for r in self.evidence_rows()
        )
        return f"""# 年度決算の証憑綴り

演習番号 {self.seed}。会社 L001 の会計年度は暦年、会社コード通貨は JPY とする。2026-12-10までの記録を引き継いだ。得意先・仕入先・資産の明細を照会し、次の原本に従って翌年1月末まで処理せよ。文中の日付は指定した転記日または照合日である。

| 日付 | 発行者・証拠 | 記載事項 |
| --- | --- | --- |
{rows}

伝票番号は自分で付ける。12月の profit、翌年度の繰越利益、1月の profit、両月末の Bank を紙に算出してから帳簿と比較せよ。提出物は ledger.db である。
"""


def start(folder, case, binary):
    # Prepare everything off to the side. An existing exercise is never reseeded.
    folder = folder.resolve()
    if folder.exists():
        raise EvidenceError(f"すでに存在する演習ディレクトリです {folder}")
    folder.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder.parent) as temp:
        dest = Path(temp) / "case"
        dest.mkdir()
        (dest / "evidence.md").write_text(case.evidence(), encoding="utf-8")
        (dest / "case.json").write_text(
            json.dumps(asdict(case), indent=2) + "\n", encoding="utf-8"
        )
        db = dest / "ledger.db"
        erp(binary, "init", db)
        for row in case.starter():
            erp(binary, "post", db, *row.split())
        dest.rename(folder)
    print(folder / "evidence.md")


def assess(case, binary, db, path):
    s = Submission(db, path, binary)
    checks = []

    def station(points, name):
        def register(fn):
            checks.append((points, name, fn))
            return fn

        return register

    @station(20, "入荷数量・価格差・税・支払保留")
    def purchases():
        bills = s.report(DEC, "invoice-check")
        require(len(bills) == 1, "12月に受領した請求書の件数を確かめよ。")
        bill = bills[0]
        require(
            (
                bill["receipt"],
                bill["quantity"],
                bill["invoice_net_JPY"],
                bill["initial_block"],
            )
            == ("DOCK", "4", str(case.invoice_net), "price-variance"),
            "入荷、請求数量、税抜額、保留理由を確認せよ。",
        )
        tax = s.report(DEC, "tax")
        require(
            len(tax) == 1
            and (tax[0]["doc"], tax[0]["code"], int(tax[0]["tax_JPY"]))
            == (bill["doc"], "I75", case.tax),
            "仕入先請求の税コードと課税標準を調べよ。",
        )
        rows = {r["doc"]: r for r in s.report("2027-01-07", "paylist")}
        require(
            rows.get(bill["doc"], {}).get("status") == "blocked",
            "承認前の支払状態を調べよ。",
        )
        release = db.execute(
            "SELECT d.day,c.reason FROM payment_controls c JOIN documents d ON d.id=c.doc WHERE item=? AND blocked=0",
            (bill["doc"],),
        ).fetchall()
        require(release == [("2027-01-08", "R-08")], "解除日と購買承認番号を照合せよ。")
        require(
            any(
                bill["doc"] in items
                for items in s.consumers("2027-01-10", "pay").values()
            ),
            "RIMS の支払と仕入請求を照合せよ。",
        )

    @station(15, "期末の未請求と在庫")
    def quantity():
        for day in [DEC, JAN]:
            rows = s.report(day, "grir")
            require(
                len(rows) == 1
                and (
                    rows[0]["receipt"],
                    rows[0]["quantity"],
                    int(rows[0]["pending_invoice_JPY"]),
                )
                == ("DOCK", "2", 2 * case.price),
                "入荷後に請求を受けていない数量と注文価格を照合せよ。",
            )
            order = s.report(day, "purchases")[0]
            require(
                order["pending_delivery"] == "4" and order["pending_invoice"] == "2",
                "未入荷と未請求を別々に数えよ。",
            )
            require(
                s.amounts(day, "balance", "as_of_JPY")["Raw materials"] == 18000,
                "六個の車輪を標準価格で評価せよ。",
            )

    @station(15, "二期の為替評価と決済")
    def foreign():
        exposure = s.report(DEC, "fx")
        require(
            len(exposure) == 1
            and exposure[0]["doc"] == "EXPORT"
            and int(exposure[0]["carrying_JPY"]) == case.usd * case.closing_rate,
            "12月末の外貨額と換算の向きを調べよ。",
        )
        require(not s.report(JAN, "fx"), "決済後の外貨数量を調べよ。")
        receipts = db.execute(
            "SELECT d.day,x.invoice,x.rate FROM fx_receipts x JOIN documents d ON d.id=x.doc"
        ).fetchall()
        require(
            receipts == [("2027-01-15", "EXPORT", case.payment_rate * 10000)],
            "銀行の決済レートと日付を確認せよ。",
        )
        income = s.amounts(JAN, "income", "month_to_date_JPY")
        require(
            income["Realized exchange difference"]
            == case.usd * (140 - case.payment_rate)
            and income["Unrealized exchange difference"]
            == case.usd * (case.closing_rate - 140),
            "実現差額と評価差額の解消を分けよ。",
        )

    @station(15, "固定資産台帳と償却")
    def assets():
        for months, day in [(1, DEC), (2, JAN)]:
            assets = s.report(day, "assets")
            target = (case.cost - case.salvage) * months // case.life
            require(
                len(assets) == 1
                and assets[0]["tag"] == "GAGE"
                and int(assets[0]["carrying_JPY"]) == case.cost - target,
                "稼働月からの累計償却額を検算せよ。",
            )
        require(
            any(
                "EQUIP" in items for items in s.consumers("2027-01-19", "pay").values()
            ),
            "設備代の支払期日を確認せよ。",
        )

    @station(15, "役務費の期間帰属と請求突合")
    def accrual():
        rows = s.report(DEC, "accruals")
        require(
            len(rows) == 1
            and (
                rows[0]["party"],
                rows[0]["service_ref"],
                rows[0]["carrying_JPY"],
                rows[0]["planned_reversal"],
            )
            == ("GRID", "DEC-POWER", str(case.power_estimate), "2027-01-01"),
            "検針票の見積りと戻入予定を照合せよ。",
        )
        jan = s.report(JAN, "accruals")[0]
        require(
            jan["carrying_JPY"] == "0"
            and jan["invoice_net_JPY"] == str(case.power_bill),
            "見積書と実際の請求を対応させよ。",
        )
        voucher = db.execute(
            "SELECT party,reference,doc_date FROM vouchers WHERE doc=?",
            (jan["invoice"],),
        ).fetchone()
        require(
            voucher == ("GRID", "E-04", DEC),
            "原本の発行者、証憑番号、証憑日を確かめよ。",
        )
        require(
            any(
                jan["invoice"] in items
                for items in s.consumers("2027-01-20", "pay").values()
            ),
            "電力会社への送金の相手伝票を確かめよ。",
        )

    @station(20, "二期の決算・利益繰越・再現")
    def closing():
        ppv = 6 * (case.price - 3000) + case.invoice_net - 4 * case.price
        base = case.cost - case.salvage
        dec_profit = (
            case.usd * case.closing_rate - ppv - case.power_estimate - base // case.life
        )
        jan_profit = (
            case.usd * (case.payment_rate - case.closing_rate)
            + case.power_estimate
            - case.power_bill
            - (2 * base // case.life - base // case.life)
        )
        cash = (
            500000
            - case.gross
            + case.usd * case.payment_rate
            - case.cost
            - case.power_bill
        )
        for day, bank, profit in [(DEC, 500000, dec_profit), (JAN, cash, jan_profit)]:
            require(
                s.amounts(day, "income", "month_to_date_JPY")["Profit for the month"]
                == profit
                and s.amounts(day, "balance", "as_of_JPY")["Bank"] == bank,
                "損益の期間と預金の増減を別々に照合せよ。",
            )
            s.report(day, "audit")
        require(not s.items(JAN), "確定済み債権債務の支払・回収を確認せよ。")
        retained = next(r for r in s.report(JAN, "fiscal") if r["code"] == "RE-BF")
        require(
            int(retained["opening_signed_JPY"]) == -dec_profit,
            "年度の繰越利益を再計算せよ。",
        )
        docs = list(
            db.execute("SELECT day,id,kind,arguments FROM documents ORDER BY seq")
        )
        starter = [tuple(line.split(maxsplit=3)) for line in case.starter()]
        require(docs[: len(starter)] == starter, "引き継いだ帳簿を確認せよ。")
        expected = Counter((r.split()[0], r.split()[2]) for r in case.solution())
        require(
            Counter((r[0], r[2]) for r in docs[len(starter) :]) == expected,
            "証憑・締め指示の日付と処理履歴を照合せよ。",
        )
        verify_replay(db, binary, docs)

    marks = []
    for points, name, check in checks:
        try:
            check()
            marks.append((points, points, name, ""))
        except (
            EvidenceError,
            sqlite3.Error,
            ValueError,
            KeyError,
            IndexError,
            StopIteration,
        ) as error:
            marks.append((0, points, name, str(error) or "必要な明細が見つからない。"))
    return marks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["start", "grade", "answer"])
    parser.add_argument("folder", type=Path)
    parser.add_argument("--seed", type=int)
    parser.add_argument("--erp", type=Path, default=DEFAULT_ERP)
    args = parser.parse_args()
    try:
        if args.action == "start":
            seed = (
                args.seed
                if args.seed is not None
                else random.SystemRandom().randrange(1, 2**31)
            )
            start(args.folder, Case.generate(seed), args.erp.resolve())
            return 0
        if args.seed is not None:
            parser.error("--seed is used when starting a new case")
        case = Case(
            **json.loads((args.folder / "case.json").read_text(encoding="utf-8"))
        )
        if args.action == "answer":
            print("\n".join(case.solution()))
            return 0
        with (
            snapshot_of(args.folder / "ledger.db", args.erp.resolve()) as saved,
            readonly(saved) as db,
        ):
            marks = assess(case, args.erp.resolve(), db, saved)
        for points, maximum, name, reason in marks:
            print(
                f"{points:2}/{maximum:2}  {name}" + (f" — {reason}" if reason else "")
            )
        score = sum(m[0] for m in marks)
        print(f"{score}/100")
        return 0 if score == 100 else 1
    except (EvidenceError, sqlite3.Error, OSError, TypeError, ValueError) as err:
        print(err, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
