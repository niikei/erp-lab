#import "terms.typ": sources, term
#import "style.typ": accent, hair
== 現場の連絡と会話 <conversation-index>

最初の発言は、担当者の受信箱や作業依頼に届く短い連絡である。問い合わせに対して、どの証拠をそろえれば判断できるか。英語の発言の下に、同じ場面における日本語の言い方を掲げた。登場人物と会話は本書の設例である。「SAP 表示」の英文は末尾に示した SAP の公開資料による。対訳は本書による。番号のうち F0770 exception 006 は支払案における例外の識別子である。

#for (i, d) in json("terms.json").dialogues.enumerate() {
  block(width: 100%, breakable: false, above: 7pt, below: 5pt)[
    #metadata(d.key)#label("dialogue-" + d.key)
    #text(fill: accent, weight: "bold")[会話 #str(i + 1)　#d.japanese] \
    #emph(d.english)
    #for t in d.turns {
      block(inset: (left: 7pt), stroke: (left: hair), above: 4pt, below: 2pt)[
        #text(
          size: 8pt,
          fill: accent,
          weight: "bold",
        )[#t.role_en · #t.role_ja] \
        #text(lang: "en", size: 9pt, t.en) \
        #text(size: 9pt, t.ja)
      ]
    }
    #for m in d.system_messages {
      let src = sources.find(s => s.id == m.source)
      block(inset: 5pt, width: 100%, fill: rgb("#f2f5f5"))[
        *SAP 表示　#m.code*　#text(size: 8pt, link(src.url)[#src.id]) \
        #text(lang: "en", size: 9pt, m.en) \ #text(size: 9pt)[本書訳　#m.ja]
      ]
    }
    #text(size: 7.8pt)[#for (n, k) in d.term_keys.enumerate() {
      if n > 0 { [ · ] }
      term(k, bilingual: false)
    }]
  ]
}
