#import "style.typ": *

= 三つの評価実験 <closing-labs>

数量の等式は成立するが、金額には差が残ることがある。四台とも完成しても、実際に支払った賃金は見積額と一致するとは限らない。USD 建ての債権を全額回収しても JPY 額は変わりうる。耐用月数で割り切れない取得価額もある。本章の三つの帳簿はそれぞれ独立である。各設例で同じ勘定が何をもって「零になるべきか」を先に定める。

== 標準原価と実際投入額

```sh
mise run erp init job.db
mise run erp run job.db cases/production-variance.erp
mise run erp report job.db 2026-07-06 orders
mise run erp report job.db 2026-07-08 orders
mise run erp report job.db 2026-07-09 income
```

材料四台分の実際払出額は 72,000 円、四台分の direct labor の支払額は 10,000 円であった。予定賃金は 8,000 円である。完成時の入庫は一台 20,000 円の standard cost による。三台が完成した2026-07-06に order に残る金額は $72000+10000-60000=22000$ 円である。「一台が未完成」という数量の観察だけでは、この 22,000 円を求められない。

四台目が完成すると、order の残額は $82000-80000=2000$ 円になる。未完成品は零である。この日に照会される WIP 勘定には精算待ちの差額が含まれる。翌日 `settle-order` を行うと Production variance に 2,000 円を debit、WIP に 2,000 円を credit し、order の金額も零となる。数量ゼロと残高ゼロは異なる条件である。

*問*　実際の賃金を 7,400 円に変え、一台の standard cost を保て。最終検査後、settlement の向きはどうなるか。
*解*　払出と賃金の合計は 79,400 円。80,000 円の finished goods が記録された時点で差額は $-600$ 円である。settlement は WIP に 600 円を debit、Production variance に 600 円を credit する。SAP の製造原価計算には、原価要素、数量差・価格差の内訳、決済先などの設定がある。本例は一つの order を完納した後、その差を一科目へ移す方式による。

=== 数量は正でも order の残高が負になる例

100 台分の材料 1,800,000 円と賃金 100,000 円を投入し、96 台を標準単価 20,000 円で倉庫に入れたとする。精算前の order 残高は $1900000 - 1920000 = -20000$ 円である。一方、作業場には未完成品が四台ある。負の 20,000 円をこの四台の評価額と解することはできない。

ここでは同一 order の加工済み台数に実際賃金を均等配賦する。未完成四台分の材料は 72,000 円、賃金は 4,000 円である。従って WIP の目標額は 76,000 円となる。差額 96,000 円を WIP に debit、Production variance に credit すると、すでに完成した 96 台に帰属する有利差異が当期に現れる。全台が完成した翌月に残る有利差異は 4,000 円である。

```sh
mise run erp init wip.db
mise run erp run wip.db cases/month-end-wip.erp
mise run erp report wip.db 2026-11-25 costing
mise run erp report wip.db 2026-11-30 costing
mise run erp report wip.db 2026-12-01 income
```

一般に未完成品の材料費は未完成の払出台数から求める。加工済みかつ未完成の台数を $l-f$、累計実際賃金を $W$ とすると、未完成品へ配賦する賃金は $floor(W(l-f)/l)$ 円である。$l=0$ のときは零とする。一円未満の端数は完成側に帰属させる。月末時点に差があれば、未完納の order には `wip-value`、完納した order には `settle-order` を先に行う。これは本書の評価規則であり、SAP の設定別 WIP 計算のすべてを表すものではない。

== USD 建ての receivable

```sh
mise run erp init fx.db
mise run erp run fx.db cases/foreign-currency.erp
mise run erp report fx.db 2026-09-30 fx
mise run erp report fx.db 2026-10-10 income
mise run erp account fx.db 2026-10-10 1110
```

service invoice の外貨額は 1,000.00 USD である。取引通貨の最小単位は cent、元帳の最小単位は円である。rate は「1 USD 当たりの JPY」とし、小数点以下四桁まで指定する。cent で表した金額を $n$、一万倍した rate を $r$ とすれば、円単位の金額は $floor((n r + 500000) / 1000000)$ である。正の外貨額に一度だけ四捨五入を適用する。$0.01$ USD を $150$ JPY/USD で換算すると $1.5$ 円を経て $2$ 円となる。

#matrix(
  ([日付], [rate], [JPY 帳簿価額], [当該事象の損益]),
  (
    ([2026-08-15 請求], [145.00], [145,000], [売上 145,000]),
    ([2026-08-31 評価], [150.00], [150,000], [評価益 5,000]),
    ([2026-09-30 評価], [149.00], [149,000], [評価損 1,000]),
    ([2026-10-10 回収], [148.50], [債権 0], [差引損 500]),
  ),
)

invoice の原額 145,000 円は trade receivables に保ち、月末の増減は Receivables valuation adjustment に記入する。従って9月末は $145000+4000=149000$ 円である。9月にもう一度 4,000 円の利益を加えれば8月の評価益を二重に数えてしまう。必要な増減は $4000-5000=-1000$ 円である。

回収日に bank は 148,500 円増加し、原額に対する realized exchange gain は 3,500 円となる。同時に、前月末に残った unrealized gain 4,000 円と評価調整を取り消す。10月に生じる純損は 500 円である。設立から決済までの為替差の総額は $5000-1000-500=3500$ 円となり、実際の受取額と原額との差に等しい。Lean の `valuation_deltas` はこの相殺を四つの任意の整数について検査する。換算レートの正当性と採用日付は別に証憑を要する。

初回換算額が零円となる請求はこの元帳に登録できない。登録済みの外貨債権を後日に評価して零円になる場合には、決済するまで USD の未決済数量が残る。

この実験の対象は一つの USD 建て receivable の全額決済である。追加通貨の評価と SAP の評価設定は発展章で扱う。三角換算と外貨の部分回収は本例の範囲外である。

== 定額法の端数と固定資産台帳

計測器 METER の取得価額は 1,021 円、residual value は 20 円、useful life は説明のため三か月に縮める。これは管理部門で使う機器とし、depreciation を当期の費用に計上する。製造現場で使う機械の間接費配賦はこの仮定と異なる。acquisition と supplier invoice を同日に一度記録し、翌月の支払では equipment account を動かさない。

```sh
mise run erp init asset.db
mise run erp run asset.db cases/equipment.erp
mise run erp report asset.db 2026-09-30 assets
mise run erp report asset.db 2026-10-31 assets
mise run erp trace asset.db SALE
```

depreciable amount を $B$、useful life を $n>0$ か月とする。稼働開始月からの経過月数を $0 <= k <= n$ とし、累計目標を $A_k=floor(k B / n)$ 円に定める。各月の depreciation は $A_k-A_(k-1)$ 円である。$A_0=0$ と $A_n=B$ から、全月分の和は厳密に $B$ となる。毎月 $floor(B/n)$ 円とする方法は、本例では二円を残す。

#matrix(
  ([月末], [累計目標／円], [当月／円], [net book value／円]),
  (
    ([8月末], [333], [333], [688]),
    ([9月末], [667], [334], [354]),
    ([10月末], [1,001], [334], [20]),
  ),
)

2026-11-04に 25 円で売却すると、処分益は 5 円である。cost 1,021 円を credit、accumulated depreciation 1,001 円と bank 25 円を debit、残りの 5 円を処分損益の credit とする。資産台帳には `disposed` の記録が残る。この照会を取得日からやり直せば、いつまでその機器を保有していたか分かる。

本モデルでは月末までに経過した全月の累計目標から既計上額を引く。月の途中の処分には前月末までの depreciation が要る。未計上なら処分前に `depreciate` を実行する。複数の depreciation area、日割り、税法上の償却限度はこの台帳には設けていない。SAP の depreciation key と area の役割は後の発展章で比較する。

=== 月末の計画と転記日

`report DB DATE close-review` は未処理の事項を基準日現在で示す。たとえば2月末の depreciation をまだ転記していない資産については、台帳の予定額と累計転記額の差が現れる。2026-03-01に2月分を追いつき計上すれば、その journal entry の費用は3月の P&L に入る。2月末の報告を再照会しても、後から記録した費用は加わらない。したがって、締める前の review と締めた後の修正は同じ操作ではない。

証憑未着の GR/IR や支払保留中の請求は、残っていること自体では誤りと定まらない。bank statement が供給されていなければ、外部との照合には証拠が不足している。これらは `review` または `evidence needed` と示す。一方、order に本書の規則で配分すべき原価差が残るときは `blocks close` となり、月末の `close` はその伝票を受け付けない。
