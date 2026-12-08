#import "style.typ": matrix

== 支払案を実行する <payment-run>

2026-04-10が今度の支払日、20日がその次の支払日である。仕入先 RIM の買掛が五件ある。今日すべて払えば、約定より早く現金を手放す。すべて20日まで待てば、期日を過ぎる請求や割引を失う請求がある。どれを今回の支払に回すべきか。

*選定規則.*　各 invoice の額面から既発行の credit memo と当該請求に充当した前払金を控除した残額を $b$ とし、日付 $t$ に得られる端数処理後の割引額を $d(t)$ と書く。当社は仕入先一社、円建て、支払方法一種に取引を限る。支払保留を最初に除く。残額が零なら請求とそれを相殺する明細を消し込む。残額が正なら、次回より早く期日を迎えるもの、または待つことで割引が小さくなるものを選ぶ。このとき予定支払額は $b-d(t)$ である。丸めにより割引が残額の全部に達する例外は担当者の確認に回す。

#matrix(
  ([請求], [2026-04-10の資料], [選定の根拠], [予定額（円）]),
  (
    ([A-DUE], [30,000、10日期日], [当日が満期], [30,000]),
    ([B-EARLY], [100,000、貸方票10,000], [割引が2%から1%へ], [88,200]),
    ([C-HOLD], [50,000、8日期日], [検収証憑を照会中], [0]),
    ([D-NEXT], [12,000、20日期日], [次回当日に支払可], [0]),
    ([E-ZERO], [2,000、貸方票2,000], [全額相殺], [0]),
  ),
)
B-EARLY の割引額は $90 000 times 0.02 = 1 800$ 円。10日の案 PLAN に五件の判断を保存する。支払実行 RUN で、A-DUE に30,000円、B-EARLY に88,200円を記帳する。E-ZERO にも消込を記録する。予定額が零である三行のうち、この一行だけは処理が完了した。翌日の銀行明細 ST に対応する預金仕訳の集合を $M$ とおく。出金を負とすれば、$M$ の金額の和は $-30 000 - 88 200 = -118 200$ 円で、ST 一行の金額に等しい。同じ ST が二枚の請求の照会画面に現れる。この二行にある銀行の額を足すと、引落を二重に数える。

```sh
mise run erp init payment.db
mise run erp run payment.db cases/payment-run.erp
mise run erp report payment.db 2026-04-10 payment-history
mise run erp trace payment.db RUN 2026-04-10
mise run erp report payment.db 2026-04-11 payment-evidence
mise run erp report payment.db 2026-04-30 open
```

*問.*　20日に C-HOLD の検収が確認された。同日が期日の請求も含めた第二回の支払金額と、月末に残る仕入先を答えよ。月末の仕入先明細だけを見て、10日にどの請求が保留だったかを説明できるか。

*解.*　20日の支払は $50 000+12 000=62 000$ 円。PINE は二回とも今回の仕入先選択に含まれず、4,000円の買掛が残る。10日時点の保留理由は保存済みの PLAN と HOLD へ戻って読む。ERP Lab では案の作成に仕訳は伴わない。実行時に同日の証跡を読み直し、保留や貸方票の変更があれば新しい案を要する。一つの支払実行に属する子伝票は同じ DB transaction で確定する。

*SAP での照会.*　Public Edition の F0770 では日付と run ID で案を選び、ログで支払と例外を調べる。F0712 の supplier line items から実行後の消込を、F6782 から期日判定や支払方法の決定で生じた例外を確認できる。実際の選定には支払方法、銀行、登録日の上限なども関わる。本演習は一請求につき一つの精算伝票を作る。教材では F0770、F6782 に案 ID と照会基準日を続けて入力する。支払媒体の作成と銀行への送信は SAP 側の別工程である。#link("https://help.sap.com/docs/s4hana-cloud-best-practices/accounts-payable-j60-no/release-payment-proposal?version=2608")[SAP Best Practices · Release Payment Proposal] ／ #link("https://learning.sap.com/courses/explaining-the-outgoing-payment-process/processing-automatic-payments_d64e8937-9da9-4cd2-9e8c-093e2bb407f8")[SAP Learning · Processing Automatic Payments]
