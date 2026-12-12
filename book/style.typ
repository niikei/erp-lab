#let ink = rgb("#202b34")
#let accent = rgb("#215969")
#let hair = 0.45pt + rgb("#c4d1d2")
#let serif = ("Libertinus Serif", "Noto Serif CJK JP")
#let sans = ("Noto Sans CJK JP", "Libertinus Serif")
#let note(title, body) = block(
  width: 100%,
  stroke: (left: 1.4pt + accent),
  inset: (left: 10pt, y: 2pt),
  above: 9pt,
  below: 10pt,
)[
  #text(fill: accent, weight: "bold")[#title]　#body
]
#let matrix(head, rows, alignments: auto) = {
  let n = head.len()
  table(
    columns: (1fr,) * n, align: alignments, stroke: none, inset: (
      x: 4pt,
      y: 4pt,
    ),
    table.hline(stroke: 0.8pt + accent),
    table.header(..head.map(h => text(
      size: 0.89em,
      weight: "bold",
      fill: accent,
      h,
    ))),
    table.hline(stroke: hair),
    ..rows.flatten(),
    table.hline(stroke: hair),
  )
}
#let ny(s) = {
  let v = str(s)
  if v.starts-with("-") { return [−#ny(v.slice(1))] }
  if v.len() <= 3 { return v }
  [#ny(v.slice(0, v.len() - 3)),#v.slice(v.len() - 3)]
}

// Only the completed panels become SVGs. Their labels align within each node.
#let diagram-pair(first, second, description) = context {
  if target() == "html" {
    html.elem("div", attrs: (
      class: "diagram-pair",
      role: "img",
      aria-label: description,
    ))[
      #html.frame(first)
      #html.frame(second)
    ]
  } else {
    align(center, grid(
      columns: (68mm, 68mm),
      gutter: 3mm,
      first, second,
    ))
  }
}
