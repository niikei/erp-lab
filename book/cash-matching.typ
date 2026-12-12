#import "style.typ": *

= 入金から消込候補を求める <cash-candidates>

2026-08-03の朝、得意先 AO から六万四千円の入金が二件届いた。金額の等しい請求 A-101、A-102 が残っている。銀行は入金が二件あったことを証している。この時点で、どちらの請求に対する送金であったかを確定できるだろうか。

== 候補と証憑 <case-ambiguous-receipt>

*定義.*　基準日 $t$ における *candidate graph*（候補グラフ）を二部グラフ $G_t=(R_t,I_t,E_t)$ とする。本設例で $R_t$ は未消込の円建て得意先入金、$I_t$ は同じ日に未消込である国内売掛の正の明細の集合である。$(r,i) in E_t$ とする条件は、得意先と金額が一致し、さらに入金に請求番号の指定があれば、その番号が $i$ であることとする。辺は候補一組を表す。消込を転記した日は別に記録される。

*命題.*　一対一の対応だけを許す。入金 $r$ と請求 $i$ が互いに相手一つだけを候補に持つなら、組数が最大の対応は必ず $(r,i)$ を含む。

*証明.*　その辺を含まない対応を取る。$r$ を使う他の辺も、$i$ を使う他の辺もないから、$(r,i)$ を追加しても頂点は重ならない。組数は一つ増える。よって先の対応は最大ではなかった。□

命題が定めるのは、与えた候補の中での対応である。入金者の意図は別の証拠を要する。たとえば KIRI の入金一件と請求一件がともに六万四千円でも、摘要が空欄なら、担当者が確認できた根拠は得意先と金額までである。

AO の六万四千円の二件では、行を入金順、列を請求番号順に取る。候補行列 $A$ と、両方の入金を使い切る二つの対応 $X_1, X_2$ は次となる。
$ A=mat(1, 1; 1, 1), quad X_1=mat(1, 0; 0, 1), quad X_2=mat(0, 1; 1, 0). $
どちらの対応でも各行・各列の和は一、入金の合計は十二万八千円である。2026-08-05の送金通知は一件目に A-102、二件目に A-101 を指定した。この証憑によって $X_2$ に定まる。3日の基準日で照会すれば、5日の処理を終えた後にも四本の候補辺が再び得られる。

#link("https://niikei.github.io/erp-lab/lab/?case=cash-matching&report=cash-matches&day=2026-08-03")[2026-08-03の候補図]を開き、得意先 AO の六万四千円と YUZU の一万二千円を比較せよ。後者は各入金から見れば候補は一つしかない。同じ請求を指定した入金が二件あるため、その請求から見れば相手は二つある。YUZU に照会するとき、入金伝票のどの番号と金額を二件分伝えればよいか。

== 金額がずれるとき

SUMI の入金は八千円で、指定された S-501 の未消込額は八千二百円である。差額二百円を見つけただけでは、振込手数料、値引き、又は後日入金のいずれとも決まらない。入金額、請求額、指定番号を併記し、売掛担当は送金通知と契約条件を照合する。本設例の候補規則は円建て・同額・一対一に限る。分割入金、合算入金、外貨評価、早期支払割引にはそれぞれの証憑と計算を要する。

```sh
mise run erp init candidates.db
mise run erp run candidates.db cases/cash-matching.erp
mise run erp report candidates.db 2026-08-03 cash-matches
mise run erp report candidates.db 2026-08-05 cash-matches
mise run erp trace candidates.db A-CLR-1
```

#pagebreak()
== 同額の組を図に読む

#let candidates = json("../target/book-data.json").payment_figures.candidates
#let diagram(party, amount) = {
  let rows = candidates.filter(r => (
    r.party == party and r.received_JPY == str(amount)
  ))
  let receipts = rows.map(r => r.receipt).dedup()
  let invoices = rows.map(r => r.candidate_invoice).filter(i => i != "").dedup()
  let ys(ids, key) = (
    (if ids.len() == 1 { 28 } else { 18 + 20 * ids.position(x => x == key) })
      * 1mm
  )
  let node(x, y, id) = place(top + left, dx: x, dy: y - 4.5mm, block(
    width: 19mm,
    height: 9mm,
    radius: 2pt,
    fill: white,
    stroke: hair,
    align(center + horizon, text(size: 8pt, weight: "bold", id)),
  ))
  block(width: 68mm, height: 49mm)[
    #place(top + left, dx: 1mm, [*#party*　¥#ny(amount)])
    #place(top + left, dx: 3mm, dy: 7mm, text(size: 8pt)[入金])
    #place(top + left, dx: 46mm, dy: 7mm, text(size: 8pt)[請求候補])
    #for r in rows.filter(r => r.candidate_invoice != "") {
      place(top + left, line(
        start: (20mm, ys(receipts, r.receipt)),
        end: (46mm, ys(invoices, r.candidate_invoice)),
        stroke: (
          paint: accent,
          thickness: 0.9pt,
          dash: if r.advice_reference == "" { "dashed" } else { "solid" },
        ),
      ))
    }
    #for id in receipts { node(1mm, ys(receipts, id), id) }
    #for id in invoices { node(46mm, ys(invoices, id), id) }
  ]
}
#diagram-pair(
  diagram("AO", 64000),
  diagram("YUZU", 12000),
  "AO は二件の入金がそれぞれ二件の請求を候補とする。YUZU は二件の入金が同じ請求 Y-204 を指定している。",
)
*図 3.*　2026-08-03の帳簿を得意先・入金額別に表示した。AO の破線は得意先と金額の一致、YUZU の実線は指定された請求番号の一致も含む。どちらも消込前の図である。

YUZU の図で Y-204 に二本の辺が入っている。各入金を別々に見れば、相手の請求番号も金額も一致する。ところが請求は一件しかない。仮に先着順で一件だけを消し込めば、残る一件の入金はなお説明を要する。入金伝票、銀行の二件の記帳番号、得意先の送金通知を並べれば、二重記帳と二重送金を区別する手掛かりが得られる。

*問.*　片方が送金通知を伴う場合を考える。AO の一件目が A-102 を指定し、二件目は請求番号を持たないとする。第一行から一本の辺を除き、両方の入金を使い切る対応をすべて書け。二件目の充当先について、何を仮定したときに答えが一つとなるか。

*解.*　第一行が使える列は A-102 一つとなる。二件の入金をこの二請求へ一対一に充当し、双方を使い切るという仮定の下では、残る二件目は A-101 に対応する。二件目が前受金である可能性を残せば、その対応を確定することはできない。

*SAP での照会.*　SAP S/4HANA Cloud Public Edition 2608 の *Clear Incoming Payments*（F0773）では、得意先勘定で未消込明細を一覧にして手で選べる。支払参照を使う検索は設定に従い、候補を消込対象に提示する。一方、銀行明細・lockbox 明細の処理規則には allocation algorithm がある。たとえば ONE_EXACT_MATCH は、同額の未消込明細を一件に特定できる場合を扱う。演習画面の辺は、すでに記帳した入金の検討に用いる本書独自の規則である。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/340f87546ccd9c62e10000000a445394.html")[SAP Help · Clear Incoming Payments]　#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/ee9ee0ca4c3942068ea584d2f929b5b1/e06a7925f954416793cd34e0e9c667a1.html?version=2608.00")[SAP Help · Allocation Algorithms]
