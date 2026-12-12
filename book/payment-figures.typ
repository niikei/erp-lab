#import "style.typ": *
#let figures = json("../target/book-data.json").payment_figures

= 入金を図に表す

== どの請求を消したか <matching-graph>

得意先 BIRCH への請求を左に、入金を右に置く。消込伝票が一つの請求と一つの入金を含むとき、その二頂点を辺で結ぶ。二つの図は同じ帳簿を別々の基準日で読んだものである。両日とも六万四千円の入金は一件だけである。

#let panel(key, title) = {
  let notes = figures.edges.filter(e => e.clearing == key)
  let invoices = figures.vertices.filter(v => v.amount > 0)
  let receipt = figures.vertices.find(v => v.amount < 0)
  let chosen = invoices.position(v => notes.any(e => e.item == v.doc))
  assert(notes.len() == 2 and notes.any(e => e.item == receipt.doc))
  let vertex(x, y, label, value) = {
    place(top + left, dx: x, dy: y, block(
      width: 23mm,
      height: 12mm,
      stroke: hair,
      fill: white,
      radius: 2pt,
      align(center + horizon)[#text(
          size: 8.4pt,
          weight: "bold",
        )[#label] \ #text(size: 8pt)[¥#ny(calc.abs(value))]],
    ))
  }
  block(width: 68mm, height: 47mm)[
    #place(top + left, dx: 1mm, [*#title*])
    #place(top + left, dy: 7mm, dx: 1mm, text(
      size: 8pt,
    )[#notes.first().day　#key])
    #place(top + left, line(
      start: (24mm, (19 + 16 * chosen) * 1mm),
      end: (43mm, 27mm),
      stroke: 1.2pt + accent,
    ))
    #for (i, v) in invoices.enumerate() {
      vertex(1mm, (13 + 16 * i) * 1mm, v.doc, v.amount)
    }
    #vertex(43mm, 21mm, receipt.doc, receipt.amount)
  ]
}
#diagram-pair(
  panel("BAD-MATCH", [送金案内と不一致]),
  panel("APPLY-B", [取消・再消込の後]),
  "5月2日は入金 BANK-B が請求 AR-C と結ばれている。5月21日の再消込では同じ入金が請求 AR-B と結ばれている。",
)
*図 1.*　頂点は明細、辺は各基準日で有効な消込を表す。辺のない請求が、その日に残る open item である。送金案内には AR-B とある。

*命題.*　得意先ごとの未消込額の合計から、消込の辺は一意に定まらない。

*証明.*　二枚の請求を $b,c$、入金を $p$ とする。辺が $brace.l (c,p) brace.r$ のとき残る明細は $b$、辺が $brace.l (b,p) brace.r$ のときは $c$ である。$b,c$ の額は等しい。したがって残額は等しく、辺は異なる。□

*演習.*　2026-05-21に監査人が2026-05-02現在の明細を照会した。どちらの図を渡すべきか。2026-05-21の訂正後に5月2日の図をもう一度取り出し、元伝票が保たれていることを確かめよ。

```sh
mise run erp init matching.db
mise run erp run matching.db cases/month-one.erp
mise run erp run matching.db cases/wrong-clearing.erp
mise run erp run matching.db cases/reset-clearing.erp
mise run erp report matching.db 2026-05-02 open
mise run erp report matching.db 2026-05-21 open
mise run erp trace matching.db BANK-B 2026-05-02
```

*照合.*　各一覧から BIRCH の行だけを読む。2026-05-02には AR-B、21日には AR-C が残る。訂正後も、この二つの問いには異なる答えを返せなければならない。銀行への入金時点は一度である。

#pagebreak()
== 入金日と消込日の間 <payment-steps>

2026-06-01、検査料一万円を請求した。3日に全額が銀行に入り、5日に担当者が請求と入金を消し込んだ。1日の終わりを基準とし、預金の増加累計を $P(t)$、売掛金の符号付き残高を $R(t)$、未消込の借方明細の合計を $O(t)$ と書く。この得意先以外の転記はない。

#let steps(field, title) = {
  let series = figures.series
  let xpos(i) = (31 + 16 * i) * 1mm
  let maximum = calc.max(..series.map(r => r.at(field)))
  let ypos(row) = (15 - 8 * row.at(field) / maximum) * 1mm
  let pen = 1.1pt + accent
  block(width: 100%, height: 22mm)[
    #place(top + left, dx: 0mm, dy: 2mm, text(
      size: 8.5pt,
      weight: "bold",
      title,
    ))
    #for (v, y) in ((maximum, 7mm), (0, 15mm)) {
      place(top + left, dx: 18mm, dy: y - 2.2mm, text(size: 7pt, ny(v)))
      place(top + left, line(
        start: (xpos(0), y),
        end: (xpos(6), y),
        stroke: hair,
      ))
    }
    #for (i, row) in series.enumerate() {
      let y = ypos(row)
      if i > 0 {
        let prev = ypos(series.at(i - 1))
        place(top + left, line(
          start: (xpos(i - 1), prev),
          end: (xpos(i), prev),
          stroke: pen,
        ))
        if y != prev {
          place(top + left, line(
            start: (xpos(i), prev),
            end: (xpos(i), y),
            stroke: pen,
          ))
        }
      }
      place(top + left, dx: xpos(i) - 1.5pt, dy: y - 1.5pt, circle(
        radius: 1.5pt,
        fill: accent,
      ))
    }
  ]
}
#let timeline = [
  #steps("cash", [入金 $P$])
  #steps("net", [売掛金 $R$])
  #steps("debit_open", [未消込借方 $O$])
  #block(width: 100%, height: 13mm)[
    #for (i, row) in figures.series.enumerate() {
      place(top + left, dx: (24 + i * 16) * 1mm, box(width: 14mm, align(
        center,
      )[#text(
          size: 8pt,
        )[#str(int(row.day.slice(5, 7)))/#str(int(row.day.slice(8, 10)))] \ #text(
          weight: "bold",
          size: 7pt,
        )[#row.event]]))
    }
  ]
]
#context if target() == "html" {
  html.frame(block(width: 143mm, timeline))
} else {
  timeline
}
*図 2.*　横軸は基準日、縦軸は円。点は各日の終値である。横線は次の転記まで、同じ値が続くことを表す。2026-05-31の開始残高はいずれも零。

2026-06-03の open items には、INV の借方一万円と BANK の貸方一万円が並ぶ。ゆえに $R=0$ かつ $O=10 000$。5日に APPLY が二件を結ぶと $O$ も零になる。消込の際に、銀行へ新たに一万円入ったわけではない。

```sh
mise run erp init dates.db
mise run erp run dates.db cases/payment-dates.erp
mise run erp report dates.db 2026-06-03 open
mise run erp report dates.db 2026-06-05 open
mise run erp trace dates.db APPLY
```

*問.*　3日の BANK に請求番号 INV が記されている。その一事をもって同日の $O$ を零としてよいか。2日分の open items を根拠に答えよ。


*解.*　ある日の未消込貸方の絶対額を $C(t)$ とすれば、この設例で $R(t)=O(t)-C(t)$ である。3日の $C$ は一万円、5日の $C$ は零。どちらも $R=0$ だが、売掛金が相殺された状態は3日と5日とで異なる。請求番号を入力した人の意図と、二件を実際に結んだ伝票を、別々に日付でたどれる。
