#import "terms.typ": term

= 一つの勘定に二つの表示先 <case-statement-assignment>

11月に使った帳票では、銀行口座は流動資産にあった。12月末の試算表にも勘定 1000 がある。ところが同じ帳票の資産の欄でその口座を探すと零である。伝票の脱落と、表示先の変更をどう見分けるか。

== 元帳と表示規則

#term("financial-statement-version")は、どの勘定を、どの財務諸表項目に、どの階層で表示するかを定める。元帳を選ぶと仕訳明細の集合が決まる。基準日を選ぶと合計に入る日付の範囲が決まる。同じ集合を使っても、表示先の約束を変えると見える内訳が変わる。

銀行一口の勘定残高を、借方を正として $x$ とする。演習会社は $a(x)=max(x, 0)$ を資産の銀行預金、$c(x)=max(-x, 0)$ を負債の銀行借越に表示する。任意の $x in ZZ$ について
$ a(x)-c(x)=x, quad a(x)c(x)=0. $
実際、$x >= 0$ なら $a(x)=x, c(x)=0$、$x<0$ なら $a(x)=0, c(x)=-x$ である。したがって口座を表示する側が変わったとき、その瞬間に振替伝票が必要になるわけではない。

*反例*　二口の残高が 120 と $-100$ であれば、個別に振り分けたときの資産は 120、一群にしてから振り分けたときの資産は 20 である。純額はいずれも 20 である。正の部分を取る写像は加法に関して線形ではない。SAP の #term("contra-node") によるノード残高の判定と、一勘定ごとの判定とは、この反例の区別を含んでいる。Lean の `StatementPresentation.presented_net` と `grouping_changes_gross` に純額の等式と反例を収めた。

== 12月の借越と1月の預金

事業主が2026-12-01に 100,000 円を出資し、2026-12-28に家賃 120,000 円を銀行から支払う。この口座には借越契約があるとする。2027-01-03に役務代金 50,000 円を請求し、翌日に全額を回収する。LAB1 は暦年決算、勘定単位での残高判定を採る。銀行のほか、棚卸資産、設備純額、未請求仕入などをそれぞれ一項にまとめる。

#table(
  columns: (1fr, auto, auto),
  table.header([*科目または表示項目（円）*], [*2026-12-31*], [*2027-01-04*]),
  [1000 の借方を正とした残高], [−20,000], [30,000],
  [A.CASH　銀行預金], [0], [30,000],
  [L.OD　銀行借越], [20,000], [0],
  [繰越利益（損失は負）], [0], [−120,000],
  [当年度利益（損失は負）], [−120,000], [50,000],
  [資産計 ＝ 負債・純資産計], [0], [30,000],
)

12月末の貸方側は $20000+100000-120000=0$ である。資産計が零であっても負債と純資産の内訳が零であるとは限らない。2027-01-04現在、現金の増加は入金で説明でき、当年度利益の発生は2027-01-03の役務請求で説明できる。繰越利益は前年度までの損益勘定から一度だけ集計する。

```sh
mise run erp init form.db
mise run erp run form.db cases/bank-presentation.erp
mise run erp report form.db 2026-12-31 fsv-map
mise run erp report form.db 2027-01-04 fsv
mise run erp compare-statements form.db 2027-01-04 2026-12-31 0L 0L
```

*実習（未割当て）*　`config/industrial-fsv.json` を `training-fsv.json` に複製し、L.OD の `credit` を空のリストにする。次の第一の照会では 1000 の credit_node が UNASSIGNED になる。2027-01-04に残高が借方へ戻っても、この欠落は残る。第二の集計には貸借両側への割当てが要る。1000 を L.OD の `credit` に戻し、資産・負債純資産・当年度利益を検算せよ。変更前後で同じ勘定の明細を照会し、変わったものを説明せよ。

```sh
mise run erp statement form.db 2027-01-04 training-fsv.json map
mise run erp statement form.db 2027-01-04 training-fsv.json summary
mise run erp account form.db 2027-01-04 1000
```

== SAP で照合すべき条件

*照会票*　帳票名、会社コード、元帳、会計年度と対象期間、通貨、FSV の ID と階層の基準日を控える。まず試算表上の G/L account の残高を得る。次にその勘定が所属するノードを開き、debit / credit の割当て、ノードの残高による振分け、未割当ての有無を調べる。表示方向が異なる項目どうしは、借方正にそろえてから集計の一致を確認する。

SAP S/4HANA Cloud Public Edition では *Manage Global Hierarchies*（F2918）で FSV を管理する経路がある。FSV には有効期間があり、同じ階層 ID のもとに時点の異なる版を持ちうる。作成時に contra node と bank account grouping を許す場合、対になった項目の振分けにはノード単位の残高を使える。*Balance Sheet/Income Statement*（F0708）では階層の基準日を変えて当該日に有効な構造を確認できる。多次元の *Balance Sheet / Income Statement - Multidimensional*（W0161）では年度・元帳等による比較ができる。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/c064c2531bb9b44ce10000000a174cb4.html")[SAP Help, Financial Statement Version] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/c473e4fb3bca4420badc0de89c520328/2f65c2531bb9b44ce10000000a174cb4.html")[Create an FSV] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/1b6333ea7ba34d798864361ca991c595.html")[Display an FSV for a Key Date] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/c0c54048d35849128be8e872df5bea6d/d8d608a19a5449f9916fc5a2ff8fb12f.html")[Multidimensional Report]

本例の版は一枚の JSON ファイルで固定する。版の作成・有効化、組織間での移送、取引先別の債権債務振替は実機で確認する事項である。報告の再現には帳簿の基準日とともに、使用した版のファイルも保存する。

== 二列を比較する

#term("comparison-period")を先に定める。表示項目 $j$ について、報告列の額を $r_j$、比較列の額を $b_j$ と書く。本書では差額を $r_j-b_j$ と定める。上表で1月4日を報告日とすると、銀行預金の差額は $30000$ 円、銀行借越の差額は $-20000$ 円である。銀行勘定全体の増加は $30000-(-20000)=50000$ 円となる。一般に、銀行残高が $y$ から $x$ に変化するとき、
$ (a(x)-a(y))-(c(x)-c(y))=x-y. $
これは二つの時点の等式 $a(t)-c(t)=t$ を辺々引けばよい。Lean の `StatementPresentation.change_in_net` はこの計算に対応する。

比較日を1月3日に移す。同日には売掛金が 50,000 円あり、翌日の回収で零となる。預金の表示額は 30,000 円増えるから、資産計は 20,000 円減る。負債側でも銀行借越が 20,000 円減る。いずれの日の当年度利益も 50,000 円である。一方、12月末の当年度損失と1月4日の当年度利益との差は 170,000 円になる。この二列はそれぞれ異なる年度の期首から集計した値である。年明けから4日間に稼得した利益を問うなら、答えは 50,000 円である。

*照会実習*　業務端末の演習「財務諸表」では `F0708 2027-01-04 2026-12-31` を実行し、L.OD の比較列から勘定 1000 を開く。12月の支払伝票の金額を確かめよ。次に比較日を1月3日へ進め、A.CASH と A.TRADE の差額から入金伝票を説明せよ。同一の基準日で元帳を比較するには、両方の日付に続けて報告元帳と比較元帳を順に指定する。
