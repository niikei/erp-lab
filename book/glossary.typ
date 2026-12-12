// The reflowable edition cites the page in the printed edition.
#let print-page(key) = context {
  if target() == "html" { json("../target/book-pages.json").at(key) } else {
    counter(page).at(label(key)).first()
  }
}
#import "terms.typ": anchor, cases, records, sources, term

= 英和用語辞典 <dictionary>

英語の見出しとその直下の一文を本書の定義とする。日本語には訳語と注解を付す。各項の末尾では、同じ取引を英語の *Example* と日本語の「例」で読む。SAP の設定や処理に限った定義には *SAP* と添えた。用語の射程は、たとえば settlement のように同じ綴りが複数の分野で使われる場合に殊に重要である。

同じ定義を DuckDB でも引ける。リポジトリのルートで `mise exec -- duckdb -readonly book/dictionary.duckdb` を開き、次の SQL を実行する。英語・日本語・別名の完全一致は説明文の部分一致に先立つ。

```sql
SELECT english, japanese, definition
FROM lookup('GR/IR') LIMIT 1;

SELECT english, example_en, example_ja
FROM lookup('residual item') LIMIT 1;

SELECT english, japanese
FROM terms WHERE list_contains(areas, 'FI-AR')
ORDER BY english;

SELECT key, evidence_ja, decision_ja
FROM lookup_case('督促');

SELECT case_key FROM case_terms
WHERE term_key = 'open-item';

SELECT publisher, title, url
FROM case_sources WHERE case_key = 'grir-balance';

SELECT upper(key), english, evidence_ja
FROM lookup_app('F2223');

SELECT english, japanese FROM lookup_dialogue('F5903');
SELECT turn_number, role_en, en, ja FROM dialogue_turns
WHERE dialogue_key = 'wrong-invoice' ORDER BY turn_number;
```

== 症状から引く <symptom-index>

対象を一件に定め、同じ基準日の明細どうしを比べる。各症例の「確認資料」は、原因を決める前にそろえる記録を示す。処理手順・検算・担当者への引継ぎは、各項の「症例の本文」で引く。

#for (i, item) in cases.enumerate() {
  block(width: 100%, breakable: false, inset: (bottom: 0.6em))[
    #metadata(item.key)#label("symptom-" + item.key)
    *症例#str(i + 1)　#item.symptom_ja* \
    #emph(item.english) \
    *確認資料*　#item.evidence_ja.join("") \
    *用語*　#for (j, key) in item.term_keys.enumerate() {
      if j > 0 { [・] }
      term(key, bilingual: false)
    } \
    #link(label(
      "case-" + item.key,
    ))[症例の本文 #print-page("case-" + item.key) 頁]
  ]
}

== SAP のアプリから引く

SAP Fiori のアプリと SAP GUI の取引を識別子の順に掲げる。対象エディションと利用条件は各項の典拠に従う。同じ金額でも照会する会社、元帳、基準日が違えば母集団が異なる。各項の第一文は画面で確かめる証跡、第二文は本書の帳簿で解く対応問題である。表示できる機能は業務ロールとその制限に従う。

#let apps = json("terms.json").apps.sorted(key: a => a.key)
#for item in apps {
  block(width: 100%, breakable: false, inset: (bottom: 0.6em))[
    #metadata(item.key)#label("app-" + item.key)
    *#upper(item.key)　#item.english*　#text(size: 8pt)[#item.area] \
    #item.japanese。#item.evidence_ja \
    *演習*　#item.lab_ja \
    #text(size: 8pt)[#for (i, key) in item.term_keys.enumerate() {
        if i > 0 { [・] }
        term(key, bilingual: false)
      }　#for (i, id) in item.sources.enumerate() {
        if i > 0 { [・] }
        link(label("dictionary-source-" + id))[資料#str(sources.position(s => s.id == id) + 1)]
      }]
  ]
}

#include "dialogues.typ"

== 英語から引く

#let alphabetical = records.sorted(key: item => lower(item.english))
#let initials = alphabetical.map(item => upper(item.english.first())).dedup()
#let source-number(id) = sources.position(source => source.id == id) + 1
#for initial in initials {
  heading(
    level: 3,
    outlined: false,
    bookmarked: false,
    numbering: none,
    initial,
  )
  for item in alphabetical.filter(entry => (
    upper(entry.english.first()) == initial
  )) {
    block(width: 100%, breakable: false, inset: (bottom: 0.45em))[
      #metadata(item.key)#anchor(item.key)
      #strong(item.english)　#item.japanese #h(0.4em) #text(size: 8pt)[#item.domain · #item.areas.join(" / ")] \
      #item.definition \
      #item.definition_ja \
      *Example*　#text(lang: "en", item.example_en) \
      *例*　#item.example_ja #h(0.3em)
      #box(text(size: 8pt)[資料#for (i, id) in item.sources.enumerate() {
          if i > 0 { [・] }
          link(label("dictionary-source-" + id), str(source-number(id)))
        }])
      #for (i, d) in json("terms.json").dialogues.enumerate() {
        if item.key in d.term_keys {
          h(0.2em)
          box(link(label("dialogue-" + d.key), text(
            size: 8pt,
          )[会話#str(i + 1)]))
        }
      }
      #for (i, entry) in cases.enumerate() {
        if item.key in entry.term_keys {
          h(0.2em)
          box(link(label("symptom-" + entry.key), text(
            size: 8pt,
          )[症例#str(i + 1)]))
        }
      }
    ]
  }
}

== 日本語から引く

読みの順に掲げる。右端の数字は英語見出しのページである。

#table(
  columns: (1fr, 1.4fr, auto),
  align: (left, left, right),
  stroke: none,
  inset: (x: 0pt, y: 3pt),
  table.header([*日本語*], [*English*], [*頁*]),
  table.hline(stroke: 0.5pt),
  ..records
    .sorted(key: item => item.reading)
    .map(item => (
      link(anchor(item.key), item.japanese),
      link(anchor(item.key), item.english),
      link(anchor(item.key))[#print-page("glossary-" + item.key)],
    ))
    .flatten(),
)

== 定義の典拠

会計の基礎は OpenStax、財務諸表の構成要素と棚卸資産の評価は IFRS Foundation、SAP の用法は SAP Learning を参照した。複式簿記の数学には Ellerman の論文を、データベースの動作には SQLite と Amazon Builders’ Library の解説を併記した。各項の資料番号は当該主題を扱う箇所を示す。ここでの定義と設例は本書用に記したものである。SAP の版と照合手順は製品の章に掲げた。

#table(
  columns: (2.2em, 1fr),
  align: (right + top, left + top),
  stroke: none,
  inset: (x: 2pt, y: 2.5pt),
  table.header([*番号*], [*発行者・表題*]),
  ..sources
    .enumerate()
    .map(((i, source)) => (
      [#metadata(source.id)#label("dictionary-source-" + source.id)#str(i + 1).],
      [#source.publisher. #link(source.url)[#source.title].],
    ))
    .flatten(),
)
