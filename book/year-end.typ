#import "style.typ": matrix, note
#import "terms.typ": term

= 決算日をまたぐ費用と利益 <year-end>

12月に工場事務所の電力を使い、清掃を受けた。供給者から確定請求が届くのは2027-01-06である。作業日報と検針票から、当年の電力費は 12,000 円、清掃費は 3,000 円と見積もった。12月の収益は 30,000 円、ほかの費用は零である。二期の profit を個別に求めるには、何を12月末に記録すればよいか。

== 見積り、戻入れ、確定額

#term("expense-accrual") を認識すると、Operating expenses が増え、Accrued expenses に同額の負債が生じる。まだ確定した仕入先請求書はない。使用期間と見積りの根拠を控え、会社 L001 は2026-12-31付の二伝票に2027-01-01の戻入予定日を指定した。

#matrix(
  ([転記日], [Debit], [Credit], [金額／円]),
  (
    ([2026-12-31], [Operating expenses], [Accrued expenses], [15,000]),
    ([2027-01-01], [Accrued expenses], [Operating expenses], [15,000]),
    ([2027-01-06], [Operating expenses], [Trade payables], [15,300]),
    ([2027-01-30], [Trade payables], [Bank], [15,300]),
  ),
)

二件の確定額は 12,500 円と 2,800 円であった。電力の見積りは 500 円少なく、清掃の見積りは 200 円多い。差引 300 円を1月の費用として記録した。見積りを $e$、確定額を $a$ とすれば、二期の費用を合わせた額は $e + (a-e)=a$ である。確定額の全額を1月に debit しながら estimate を戻し忘れると、費用と負債をともに $e$ だけ過大にする。

```sh
mise run erp init year.db
mise run erp run year.db cases/new-year-close.erp
mise run erp report year.db 2026-12-31 accruals
mise run erp report year.db 2027-01-06 accruals
mise run erp trace year.db MATCH-P
```

台帳の reversal、invoice、carrying_JPY は基準日現在の値である。実行した戻入は `reverse-accrual`、見積書と確定請求の照合は `match-accrual` で区別する。照合自体には仕訳がない。12月末現在では翌年の invoice の番号はまだ分からない。予定日以後に戻入が未処理なら `close-review` にその金額が表示される。実行日が遅れた場合には、この帳簿は実際に転記した日に戻入を認識する。

== 期首残高は何を残すか

Debit を正、credit を負とする。2027-01-01の #term("balance-carryforward") に際し、損益勘定を新年度の開始値零にする。貸借対照表の各勘定 $b_i$ は前期末残高を引き継ぐ。既存の #term("retained-earnings") を $h$、前期の損益勘定の符号付き残高を $p_1, dots, p_n$ と置く。配当、その他の直接的な equity 変動を省けば、期首への写像は
$ C(b,h,p)=(b, h+sum_i p_i, 0) $
である。ここで $b$ は繰越利益を除く貸借対照表の勘定ベクトルである。

*命題*　$C$ は全勘定の符号付き残高の和を保存し、$C(C(x))=C(x)$ を満たす。

*証明*　第一の主張は加法の結合法則による。一度適用すると $p$ の成分がすべて零になる。二度目に $h$ に加える値は零で、$b$ も変わらない。従って両辺は一致する。Lean の `FiscalYear.carry_idempotent` は revenue と expense を一成分ずつ持つ場合を扱う。反対に、前期の売上と原価の組を期首の繰越利益から知ることはできない。符号付きの組 $(-180,60)$ と $(-320,200)$ は同じ $-120$ を与える。

```sh
mise run erp report year.db 2027-01-31 fiscal
mise run erp report year.db 2027-01-31 carryforward
```

12月末の sales revenue と operating expenses の残高はそれぞれ $-30000$ と $15000$、前年度までの繰越利益は零である。1月の年度試算表では、繰越利益 RE-BF が $-15000$、二つの損益勘定の期首は零となる。電力等の差額により1月の profit は $-300$ 円。貸借対照表の設立以来の利益は 14,700 円である。ここで RE-BF は年度報告のために導いた行で、日々の journal にこの名称の転記を加えていない。`carryforward` により、期首値を前年度以前の元帳から再構成する。

*問*　出資金は2026-12-01に 100,000 円が払い込まれ、売掛金 30,000 円は2027-01-15に全額入金された。1月末に債権・債務は残らない。期首の Bank、当年度の Bank の debit turnover と credit turnover、期末残高を求めよ。

*解*　順に 100,000、30,000、15,300、114,700 円となる。設立からの debit turnover は 130,000 円である。月、年度、設立以来のいずれを選ぶかは、試算表の数値を突き合わせる前にそろえる。

== SAP 上の二つの処理

SAP Learning の Local Close の例では、general journal entry の予定戻入日を用意し、対象伝票を選ぶジョブで戻入を実行する。戻入日をフィールドに記した段階と、reversal document が生成された段階は区別して検証する。本例の `reverse-accrual` は、指定した複数の見積りを一つの操作で戻す。入力した中に予定日前のものがあれば全体を受け付けない。SAP の Accruals Management は、accrual object、計算、確認、periodic posting を扱う別の仕組みである。
#link("https://learning.sap.com/courses/local-close-for-the-general-ledger/setting-up-the-general-ledger-to-display-accruals-and-deferrals_b8a9fac8-1d7c-4f05-93a3-5f4d727e7ff8")[SAP Learning, Accruals and Deferrals] ／ #link("https://learning.sap.com/courses/configuring-the-financial-closing-in-sap-s-4hana/accruals-management-manual-accruals")[SAP Learning, Manual Accruals]

SAP S/4HANA Cloud Public Edition 2608 の Balance Carryforward は通貨ごとの残高を新年度に引き継ぐ。公式資料では、新年度の開始二週間前に自動処理を予定し、前年度の追加転記も繰越値へ反映する。必要なら Schedule General Ledger Jobs で Balance Carryforward のジョブを指定できる。本章の演習は一社・一元帳、暦年、報告時に算出する期首残高を用い、締済期間への遡及を禁止する。商用テナントで調べるときは fiscal year variant、元帳、繰越先勘定、ジョブの実行結果を記録する。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/49c2d553088f4308e10000000a174cb4.html")[SAP Help, Balance Carryforward] ／ #link("https://help.sap.com/docs/s4hana-cloud-best-practices/accounting-and-financial-close-j58-au/schedule-general-ledger-jobs-carry-forward-balances?version=2608")[SAP Best Practices J58, Carry Forward Balances]
