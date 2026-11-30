// terms.json is the shared vocabulary for the book and the DuckDB edition.
#let vocabulary = json("terms.json")
#let records = vocabulary.terms
#let sources = vocabulary.sources
#let cases = vocabulary.cases
#let by-key = records.map(item => (item.key, item)).to-dict()
#let anchor(key) = label("glossary-" + key)
#let term(key, bilingual: true) = {
  let item = by-key.at(key)
  let title = if bilingual { item.english + "（" + item.japanese + "）" } else {
    item.english
  }
  link(anchor(key), title)
}
