#import "style.typ": matrix, note
#import "terms.typ": term

= 税込額と元帳 <tax-invoices>

修理代の請求書に「本体 1,000 円、税 75 円、合計 1,075 円」とある。支払担当者、損益を調べる担当者、税額を照合する担当者は、同じ請求書のどの欄を読むか。この章では売手が預かった税を負債、買手が全額控除できる税を資産とする。通貨は円、一つの伝票に一つの税コードを用いる。7.5% はこの演習のために選んだ率である。

== 税コードと丸めの単位

#term("tax-code") が取引の向き、率、転記先を定める。コード I75 は仕入に係る #term("input-tax") を科目 1400 に、O75 は売上に係る #term("output-tax") を科目 2200 に集める。I0 と O0 を指定した場合、金額零の課税明細が残る。コードを省略すると課税明細を生成しない。この二つは試算表の金額のみから区別できるか。

非負の額 $x$ の円未満を $R(x)=floor(x+1/2)$ で処理する。率を $r$、税抜額を $b$、税込額を $g$、税額を $t$ と書く。入力した値によって計算の向きが決まる。

#matrix(
  ([入力], [税額], [残る欄]),
  (
    ([NET と $b$], [$t=R(b r)$], [$g=b+t$]),
    ([GROSS と $g$], [$t=R(g r/(1+r))$], [$b=g-t$]),
  ),
)

*例*　税込 2,150 円、率 $r=3/40$ なら税額は 150 円である。得意先明細の debit は 2,150 円、Sales revenue の credit は 2,000 円、Output tax の credit は 150 円となる。税込額にそのまま $3/40$ を掛けると 161 円を得る。これは税抜の課税標準を取り違えた値である。

*問*　税抜 10 円の品物を二個、三個と買う。品物ごとに丸める方法と、合計に一度適用する方法で差が出るのはどちらか。

*解*　本例の率では一個の税額は $R(0.75)=1$ 円、二個の合計に適用しても $R(1.50)=2$ 円となり、差はない。そこで数量を三個に変える。一行ずつ丸めれば 3 円、税抜 30 円を一度丸めれば $R(2.25)=2$ 円である。数量を二個に保つなら単価を 7 円とすればよい。$2 R(0.525)=2$ に対し $R(1.05)=1$ となる。ERP Lab は伝票につき一回丸める。

== 値引きのたびに一円を配り直す

税額を含む price credit が複数届く。原請求の税込額を $G>0$、記帳済みの税額を $T$ とする。すでに減額した税込額を $s$、次の減額を $c$ とする。本例の契約では、税の戻しを
$ A(s+c)-A(s), quad A(x)=R(x T/G) $
とした。値引きごとの税額を足すと中間項が消える。したがって元の全額を減額した時点では税額 $A(G)-A(0)=T$ もちょうど零まで戻る。原請求が端数を含むときに各値引を独立に丸めると、この性質は失われる。

*例*　20 円に 7.5% を加えると税込 22 円、税 2 円である。税込 6、8、8 円の順に値引くと累計配分は 1、1、2 円、各回の税額は 1、0、1 円である。各回を独立に丸めると 1、1、1 円となり、原請求で預かった税より一円多く返してしまう。

== 二か月の照合

```sh
mise run erp init tax.db
mise run erp run tax.db cases/invoice-tax.erp
mise run erp report tax.db 2026-07-31 tax-summary
mise run erp report tax.db 2026-08-31 tax
mise run erp trace tax.db BANK-IN
```

七月に修理代 1,075 円を仕入先に負い、別の得意先に 2,150 円を請求した。翌月、仕入先から税込 215 円の credit note を受け、得意先には税込 1,075 円の credit note を発行した。得意先が割引期間に残額を決済したので、残額 1,075 円に対する 2% の cash discount を税込 22 円とする。得意先から受け取るのは 1,053 円、仕入先へ支払うのは 860 円である。

#matrix(
  ([月・取引], [本体の増減], [税の増減], [税込の増減]),
  (
    ([七月　仕入], [1,000], [75], [1,075]),
    ([七月　売上], [2,000], [150], [2,150]),
    ([八月　仕入の値引], [−200], [−15], [−215]),
    ([八月　売上の値引], [−1,000], [−75], [−1,075]),
    ([八月　早期入金割引], [−20], [−2], [−22]),
  ),
)

八月末の Input tax は借方 60 円、Output tax は貸方 73 円である。両者を差し引いた額は 13 円となる。七月の課税明細は七月末のまま残る。売掛金・買掛金が消えた後も、税の照会では期をまたぐ訂正を原請求に結び付けられる。八月の cash の増加 193 円は、二か月の利益 180 円と、預かり超過の 13 円に分解できる。

== SAP S/4HANA の入力経路 <case-tax-gross-net>

請求書と転記案の税額が違うとき、証憑の課税標準、表示額が税込か税抜か、税コード、端数処理の単位を先に控える。SAP S/4HANA Cloud Public Edition の FI では、tax code と税勘定の設定に従って税を算出・転記する。税計算の基礎額、控除できない税、cash discount に伴う税調整は国・地域や設定に依存する。本章で選んだ累計配分は ERP Lab の設例の規則である。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/5a94c353b677b44ce10000000a174cb4.html")[SAP Help, Tax on Sales/Purchases] ／ #link("https://learning.sap.com/courses/customizing-core-settings-in-financial-accounting-in-sap-s4hana/maintaining-taxes-and-tax-codes")[SAP Learning, Maintaining Taxes and Tax Codes]

画面入力の自動計算を、すべての連携インターフェースにも仮定してよいか。SAP の Journal Entry SOAP API の得意先請求の例では、呼出側が tax amount と tax base amount を算定して ProductTaxItem に渡す。同じ税コードの明細は journal entry 内でまとめる。連携担当に渡す証跡には、元の三つの金額、送信した税明細、生成された仕訳を並べる。ERPNext の tax-inclusive accounting では、料金に税が含まれる指定と税の account head の双方を照合する。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/b978f98fc5884ff2aeb10c8fdeb8a43b/9628d4ab0e6a42969ebaf5c60da9605f.html")[SAP Help, Posting Customer Invoices with Output Tax] ／ #link("https://docs.frappe.io/erpnext/tax-inclusive-accounting")[ERPNext, Tax Inclusive Accounting]

演習で得た 13 円は二勘定の差額である。法域別の申告書を作るには、課税期間、控除資格、端数の単位、税務上の訂正日等をその制度に従って定める必要がある。
