#import "style.typ": *
#set document(title: "取引をたどる ERP", author: "ERP Lab", keywords: (
  "財務会計",
  "製造原価",
  "Rust",
  "SAP S/4HANA",
))
#set page(
  width: 182mm,
  height: 257mm,
  margin: (left: 20mm, right: 19mm, top: 18mm, bottom: 19mm),
  footer: context [#line(length: 100%, stroke: hair) #v(3pt) #text(
      size: 7.8pt,
      fill: accent,
    )[ERP Lab　取引をたどる ERP] #h(1fr) #counter(page).display()],
)
#set text(lang: "ja", font: serif, size: 10pt, fill: ink)
#set par(leading: 0.62em, spacing: 0.7em, justify: false)
#set heading(numbering: "1.1")
#show heading: set text(font: sans, fill: accent)
#show heading.where(level: 1): it => {
  pagebreak(weak: true)
  block(above: 0pt, below: 11pt)[#text(
    size: 19pt,
  )[#if it.numbering != none [#counter(heading).display("1")　]#it.body]]
}
#show heading.where(level: 2): set text(size: 13pt)
#show link: set text(fill: accent)
#show raw: set text(
  font: ("DejaVu Sans Mono", "Noto Serif CJK JP"),
  size: 0.83em,
)
#show raw.where(block: true): it => block(
  fill: rgb("#f2f5f5"),
  width: 100%,
  inset: 7pt,
  radius: 2pt,
  it,
)
#set math.equation(numbering: none)

#v(24mm)
#text(font: sans, fill: accent, size: 11pt)[ERP Lab]
#v(3mm)
#text(font: sans, weight: "bold", size: 31pt)[取引をたどる ERP]
#v(3mm)
#text(size: 17pt)[自転車一台から読む財務会計と製造原価]
#v(11mm)
#line(length: 100%, stroke: 1pt + accent)
#v(7mm)
4月の最終日、組立を始めた自転車は十台、完成したものは八台、得意先へ渡ったものは五台であった。二台分の車輪は作業場にあり、三台の自転車は倉庫にある。この五台の違いは、決算書のどこに現れるか。
#v(1fr)
#text(size: 10pt)[日本語版　／　英和会計用語辞典付]
#pagebreak()
#outline(title: [目次], depth: 2)
#include "reading.typ"
#include "foundations.typ"
#include "casebook.typ"
#include "payment-figures.typ"
#include "cash-matching.typ"
#include "finance-desk.typ"
#include "supplier-advance.typ"
#include "closing-labs.typ"
#include "cost-centers.typ"
#include "taxes.typ"
#include "year-end.typ"
#include "statements.typ"
#include "research.typ"
#include "sap.typ"
#include "architecture.typ"
#include "fi-reference.typ"
#include "field-guide.typ"
#include "cutover.typ"
#include "recovery.typ"
#include "practicum.typ"
#include "glossary.typ"

// Page numbers for the offline dictionary come from this exact typesetting.
#context {
  let lex = json("terms.json")
  let keys = (
    lex.terms.map(t => "glossary-" + t.key)
      + lex.cases.map(c => "case-" + c.key)
      + lex.apps.map(a => "app-" + a.key)
      + lex.dialogues.map(d => "dialogue-" + d.key)
  )
  [#metadata(
    keys.map(k => (k, counter(page).at(label(k)).first())).to-dict(),
  )<reference-pages>]
}
