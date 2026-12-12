#set document(title: "取引をたどる ERP", author: "ERP Lab")
#set text(lang: "ja", font: ("Libertinus Serif", "Noto Serif CJK JP"))
#set heading(numbering: "1.1")
// Preserve the dimensions of the account-matching diagrams and step plots.
#let drawing(it) = html.frame(block(width: 143mm, it))
#show align: drawing
#show block.where(height: 22mm): drawing
#show block.where(height: 13mm): drawing
#html.header[
  #link("../")[ERP LAB] #link("#contents")[目次] #link(
    "../reference.html",
  )[辞典] #link("../pdf/erp-lab.pdf")[PDF]
]
#html.main[
  #html.h1[取引をたどる ERP]
  #html.p[自転車一台から読む財務会計と製造原価]
  #html.elem("details", attrs: (id: "contents"))[
    #html.summary[章・節の目次]
    #outline(title: none, depth: 2)
  ]
  #html.details[
    #html.summary[SAP アプリ索引]
    #for app in json("terms.json").apps.sorted(key: a => a.key) {
      html.div(link(
        label("app-" + app.key),
        upper(app.key) + "　" + app.english,
      ))
    }
  ]
  #include "chapters.typ"
]
