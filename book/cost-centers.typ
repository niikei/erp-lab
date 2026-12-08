#import "terms.typ": term
#import "style.typ": matrix

= 一つの費用を部門別に読む <case-plant-distribution>

2026-07-03、工場共通の電力費10,001円と、梱包だけにかかった費用900円を支払った。5日には駐車料金300円を支払ったが、記録に部門の指定がない。費用勘定5100の借方は11,201円である。この額のうち、組立にいくらを負担させるか。

== 費用の発生した場所

#term("cost-center") は、組織の中で原価を集計し、その負担について責任を持つ単位である。本例では工場共通 UTIL、組立 ASSY、仕上 FINISH、梱包 PACK の四つを用いる。仕訳 POWER の第一行は勘定5100、原価センタ UTIL、借方10,001円である。第二行の900円は同じ勘定の PACK に、合計10,901円の貸方は預金に記録する。金額を勘定でまとめれば財務会計の照会に、費用明細をさらに原価センタで分ければ管理会計の照会になる。

*定義.*　#term("cost-distribution") は、発生元に集計した費用を、その原価の種類を保ったまま受取側へ移す配賦である。一件の費用 $A$ を部門 $s$ から $n$ 部門に配り、配賦額を $x_1, dots, x_n$ とする。同一の勘定で $s$ に $-A$、受取部門に $x_i$ を記録する。$sum_i x_i=A$ なら、全社の勘定の増減は零である。組立に配った額を仕掛品に含めるには、どの製造指図が用役を消費したか、どの評価で指図に負担させるかを更に定める必要がある。

2026-07-25の仮配賦は組立と仕上に $2:1$。29日にこれを取り消し、30日に確定した検針値 $3:2:1$ で梱包も含めて配り直す。次表は各日の終わりに勘定5100を集計したものである。

#matrix(
  ([基準日], [UTIL], [ASSY], [FINISH], [PACK], [未指定], [合計]),
  (
    ([2026-07-05], [10,001], [0], [0], [900], [300], [11,201]),
    ([2026-07-25], [0], [6,667], [3,334], [900], [300], [11,201]),
    ([2026-07-29], [10,001], [0], [0], [900], [300], [11,201]),
    ([2026-07-30], [0], [5,000], [3,334], [2,567], [300], [11,201]),
  ),
)

```sh
mise run erp init plant.db
mise run erp run plant.db cases/plant-services.erp
mise run erp report plant.db 2026-07-25 distribution
mise run erp report plant.db 2026-07-29 center-actuals
mise run erp report plant.db 2026-07-30 center-lines
mise run erp trace plant.db METER
mise run erp serve plant.db 0
```

未指定の300円は照会に一行を占める。これを集計から落とすと、部門計と G/L との差異が生まれる。確定配賦 METER の負担根拠は POWER の第一行である。梱包の2,567円に含まれる直接費と配賦額を、それぞれの伝票番号から求めよ。演習画面の「製造・在庫」で「配賦の根拠」を開く。配賦図の左には元の仕訳行、右には各センタと比率がある。PACK を選ぶと、同じ基準日の費用明細をたどれる。

#pagebreak()
== 一円の配り方

受取部門 $i$ の #term("receiver-tracing-factor") を正の整数 $w_i$ とし、$W=sum_i w_i$ とおく。各部門にまず $q_i=floor(A w_i/W)$ 円を配る。割り残した $L=A-sum_i q_i$ 円は、$A w_i$ を $W$ で割った余りの大きい順に一円ずつ与える。同じ余りなら、本書では原価センタコードの辞書順を採る。

*命題.*　$0<=L<n$ である。端数処理後に各部門が受ける額と厳密な比例額の差はそれぞれ一円未満で、配賦額の総和は $A$ に等しい。

*証明.*　各部門の小数部分は $0$ 以上 $1$ 未満で、その総和は整数 $L$ に等しい。よって $L<n$ である。$L>0$ なら正の小数部分は少なくとも $L$ 個あるから、追加の一円は必ず正の小数部分を持つ部門に渡る。各額は切捨額または切上額となり、総和は $sum_i q_i+L=A$ である。□

*問.*　同じ $5:3:1$ のもとで、電力費が四円から五円に増えれば、すべての部門の負担額は増えるか、等しくとどまるか。

#matrix(
  ([配賦額], [組立の理論額], [仕上の理論額], [梱包の理論額], [配賦後]),
  (
    ([4円], [$20/9$], [$12/9$], [$4/9$], [$(2,1,1)$]),
    ([5円], [$25/9$], [$15/9$], [$5/9$], [$(3,2,0)$]),
  ),
)

四円のときは梱包の余りが最大、五円のときは組立と仕上の余りが梱包より大きい。配賦総額が一円増え、梱包への配賦は一円減る。五円の控えで梱包は受取先に指定され、比率は一である。配賦額零のため財務仕訳に梱包の行は現れない。比率の記録と、円単位の転記結果を並べて調べよ。

```sh
mise run erp init rounding.db
mise run erp run rounding.db cases/distribution-rounding.erp
mise run erp report rounding.db 2026-08-02 distribution
mise run erp trace rounding.db D5
```

*SAP での照会.*　S/4HANA の Universal Allocation では、F3338A（Manage Allocations）で cycle と segment を選び、allocation context、ledger、実績・計画、sender と receiver、配賦基準を読む。F3548（Run Allocations）で test run・本実行・取消を扱い、F4363（Allocation Results）で結果を調べる。Run Results は表と network graph を切り替えられ、図では左の sender から右の receiver への対応をたどれる。原価センタの Distribution は元の費用勘定を受取側に残す。Overhead Allocation では二次原価の勘定を用いる。上の実装は一つの仕訳行を選ぶ円建ての配賦であり、整数化と同順位の扱いは ERP Lab の規約である。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/e6175604fc874bfe84aa14d2f9ae1fbd/cf45d0cf4ca04d46ae1bcf48ad072b77.html")[SAP · Run Results] ／ #link("https://learning.sap.com/courses/cost-center-and-internal-order-accounting-in-sap-s-4hana/performing-period-end-closing")[SAP Learning · Performing Period-End Closing] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/f0d042517a434458b171ff5867b18445/4c8999e494f14169b52ccb1f588c4de2.html")[SAP · Allocation Rules] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/c56f622a2edf491b9f1b596b55587009/54ca82593afb4b59a720950081371e10.html")[SAP · IAM in Universal Allocation]
