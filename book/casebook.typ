#import "style.typ": *
#import "terms.typ": term
#let data = json("../target/book-data.json")
#let april = data.april
#let may = data.may

= 帳簿を開く

一台の自転車を売るまでに、部品は仕入先の倉庫から自社の倉庫へ、倉庫から組立場へ、完成後には再び倉庫へ移る。代金の請求と支払いにはそれぞれ別の日がある。そこで、物と金が同時に動くという仮定を外し、同じ取引を数量と金額の二通りに記録する。

#term("company-code") は L001、通貨は JPY、会計年度は1月から12月とする。2026-04-01の期首残高はすべて零である。工場・倉庫・元帳は各一つ。消費税、値引き、間接費、利息はこの設例から除く。日本の制度上の税務処理を問う問題とは範囲が異なる。

== 証拠から仕訳を起こす

#term("journal-entry") の各 #term("line-item") には勘定と金額が必要である。#term("debit") を正、#term("credit") を負と約束する。出資金 300,000 円が銀行に振り込まれた時、Bank に $+300000$、Share capital に $-300000$ を記入する。貸借は釣り合う。後者の負号は株主に 300,000 円の損失が生じたことを意味しない。これは credit を負で表す約束の帰結である。

#note(
  [問 1],
  [出資の直後、cash はいくらか。profit はいくらか。両者を等しくする仕訳が必要か。],
)

*解*　cash は 300,000 円、profit は零である。資本の払込みは equity を増やす。これを revenue に計上すれば、貸借が一致したまま profit を誤る。

== 最初の実験

画面から読むには `mise run workbench` を実行し、端末に表示された番地をブラウザで開く。基準日を2026-04-30とし、Work in process の 40,000 円を選ぶ。科目 1210 の明細には MAT、WAGE、FG の三件が並ぶ。各行の金額を加えて残高を確かめ、MAT から製造指図 JOB をたどれ。次に4月末の入荷 GRK を開き、5月末の同じ伝票と比較せよ。2026-05-02の請求と8日の支払が後者の後続伝票に現れる。照会に用いる帳簿は `.lab/cycle.db` に保存される。

端末の作業ディレクトリをリポジトリの先頭とする。次のコマンドは新しい帳簿を開き、4月の十六件を転記する。各コマンドは終了時に接続を閉じる。したがって、最後の照会は保存された帳簿を新しく開き直して読むことになる。

```sh
mise run erp init cycle.db
mise run erp run cycle.db cases/month-one.erp
mise run erp trace cycle.db GRK
```

事象一件の書式は `DATE ID ACTION [ARGS...]` である。たとえば `2026-04-04 GRK receive PK 12` において、GRK は今回の受入記録、PK は参照する発注、12 は受入数量である。記録を再送するときは同じ ID を用いる。ID・日付・操作・引数がすべて一致する再送は一回目の結果を保つ。金額だけを変えた同一 ID はエラーになる。演習を別の条件で解くときは別名の DB を開く。

= 入荷と請求の間

#term("purchase-order") PK の内容は、CASTING から組立キット KIT を 12 個購入するとの約定である。営業上は一件の出来事であるが、この段階で倉庫の数量にも #term("general-ledger") にも変化はない。入荷は2026-04-04、請求書の到着は2026-05-02である。部品の standard price は発注時から一定とする。

#matrix(
  ([伝票], [品目], [受入数量], [単価（円）]),
  (
    ([GRK], [KIT], [12], [12,000]),
    ([GRW], [WHEEL], [24], [3,000]),
  ),
)
KIT はフレーム、駆動系、ハンドル、締結部品などを一組にした購入品である。完成車一台にはこの一組と二個の車輪を用いる。

*定義*　#term("gr-ir-clearing-account") は、ここでは goods receipt の評価額と対応する invoice receipt の評価額を照合する勘定とする。入荷と請求に時間差があれば残高を持つ。仕入先への債務がすでに発生している場面でも、請求書番号付きの #term("accounts-payable") は未記入でありうる。

#matrix(
  ([時点], [debit], [credit]),
  (
    ([GRK 入荷], [Raw materials 144,000], [GR/IR 144,000]),
    ([GRW 入荷], [Raw materials 72,000], [GR/IR 72,000]),
    (
      [AP-K 請求],
      [GR/IR 144,000 と#linebreak() Price variance 1,200],
      [Trade payables 145,200],
    ),
  ),
)

三行目では、請求書に 145,200 円と記載されていた。standard price を保つという本書の規則により、差額を5月の Purchase price variance に debit する。4月に入荷した KIT の単価や、4月の製品原価は変化しない。比較のため、同じ請求が 143,000 円であったと仮定せよ。GR/IR の debit は 144,000 円のままであり、差額 1,000 円は variance の credit に転じる。

```sh
mise run erp report cycle.db 2026-04-30 grir
mise run erp account cycle.db 2026-04-30 2100
```

最初の照会は請求が届いていない受入を一件ずつ返す。二番目は account 2100 の全 line item を返す。両者を突き合わせると、216,000 円という残高のうち 144,000 円が GRK、72,000 円が GRW に由来することを特定できる。

= 工場で原価はどう移るか

== 一台を数える単位

#term("bill-of-materials") は一台を構成する品目の数量を指定する。部品ベクトルを KIT, WHEEL の順に $b=(1,2)$、価格ベクトルを $p=(12000,3000)$ とする。一台当たりの材料費は $p dot b = 18000$ 円である。#term("direct-labor") を一台につき 2,000 円とし、当期に全額を銀行から支払う。作業指示 JOB では十台分を投入し、その全台に所定の加工を施した。2026-04-16までに八台が完成検査を通った。残り二台は追加費用を要しない完成検査待ちとする。この仮定の下では、八台だけに十台分の賃金を負担させる理由はない。

#matrix(
  ([事象], [数量], [借方に移す原価], [貸方]),
  (
    ([MAT · issue], [10 台分], [Work in process 180,000], [Raw materials]),
    ([WAGE · labor], [10 台分], [Work in process 20,000], [Bank]),
    ([FG · finish], [8 台], [Finished goods 160,000], [Work in process]),
    ([SH-A と SH-B], [5 台], [Cost of goods sold 100,000], [Finished goods]),
  ),
)

#term("work-in-process") は作業指示に残った原価である。材料払出から賃金の支払いまでの間には、加工費がまだ加わっていない時刻がある。したがって、任意の時点で「未完成台数 × 20,000」とする式は正しくない。払出・加工・完成の累計台数をそれぞれ $i,l,f$ とおくと、

$ "WIP" = 18000(i-f) + 2000(l-f), quad 0 <= f <= l <= i. $

2026-04-08には $(i,l,f)=(10,0,0)$ であり、180,000 円が残る。月末には $(10,10,8)$ となり、40,000 円が残る。この二時点を次の照会で比較できる。

```sh
mise run erp report cycle.db 2026-04-08 orders
mise run erp report cycle.db 2026-04-30 orders
```

== 実地棚卸と帳簿

月末に倉庫で目に見えるものを数える。車輪四個とキット二組は未払出の材料である。検査済みの自転車三台は #term("finished-goods") である。作業場の二台はこの倉庫表には現れず、JOB の WIP に残る。次表は `stock` の照会結果を組版したものである。

#matrix(([品目], [倉庫数量], [一単位／円], [評価額／円]), april.stock.map(r => (
  r.sku,
  r.on_hand,
  ny(r.unit_JPY),
  ny(r.carrying_JPY),
)))
#note(
  [問 2],
  [倉庫の完成車三台と作業場の二台をすべて finished goods に計上すると、当月の profit と財政状態の表示はどう変わるか。],
)

*解*　この設例では両者の単位当たり簿価はともに 20,000 円である。40,000 円が WIP から finished goods に移り、資産合計と profit は変わらない。一方、出荷できる在庫を二台過大に表示する。総額の照合と、品目・状態別の照合を別々に行う理由がここにある。

= 出荷、請求、入金

ASTER に三台、BIRCH に二台を引き渡した。売価はどちらも一台 32,000 円である。この設例は引渡日を revenue 認識日とし、請求書も同じ日に発行する。記録の責任を分け、出荷では数量と #term("cost-of-goods-sold") を、請求では #term("revenue") と #term("accounts-receivable") を動かす。出荷日と請求日が月をまたぐ取引には、収益の期間帰属を別途判定する必要がある。

#term("partial-payment") の例を考える。ASTER に対する請求 AR-A は 96,000 円、2026-04-26の入金 RC-A は 40,000 円である。入金の参照先を AR-A と記録しても、両者はそれぞれの金額で未消込明細に残る。次表の signed amount は debit を正とする。

#matrix(([明細], [取引先], [signed amount／円]), april.open.map(r => (
  r.doc,
  r.party,
  ny(r.amount),
)))
ASTER との正味の債権は 56,000 円、BIRCH とは 64,000 円である。銀行に入金された四万円は profit に足さない。

2026-05-03に residual item を作ると、AR-A と RC-A が未消込一覧から外れ、RES-A の 56,000 円が一行現れる。支払期日は本モデルでは元の請求から引き継ぐ。2026-05-06に残額が振り込まれれば RES-A と RC-A2 を一組として消し込める。比較のために四つの時点を読む。

```sh
mise run erp run cycle.db cases/month-two.erp
mise run erp report cycle.db 2026-04-30 open
mise run erp report cycle.db 2026-05-03 aging
mise run erp report cycle.db 2026-05-06 open
mise run erp trace cycle.db CL-A
```

本モデルの `clear` と `residual` は open item の組を記録する。正味の G/L 変動が零となる振替を省略したので、このときの G/L line item は零行である。金額の純増減を比べるときと、SAP の clearing document に現れる全明細や取引高を比べるときでは比較の範囲が異なる。

= 二期の決算

== Profit と cash の照合

#term("income-statement") のここでの期間は指定月の初日から指定日までである。4月の revenue は $5 times 32000=160000$ 円、cost of goods sold は $5 times 20000=100000$ 円、賃借料は 10,000 円。したがって当月の profit は 50,000 円である。これに対し、cash は $300000+40000-20000-10000=310000$ 円となる。入荷した材料の代金はまだ銀行から出ていない。

#matrix(
  ([4月の科目], [金額／円]),
  april
    .income
    .filter(r => int(r.month_to_date_JPY) != 0)
    .map(r => (
      r.account,
      ny(r.month_to_date_JPY),
    )),
)

#term("balance-sheet") は指定日の残高である。ここでは未処分の累積損益を equity に含める。期末に損益振替伝票を作らず、報告時に開始以来の earnings を集計する。4月末・5月末の少なくとも一方に残高のある科目を次表に掲げる。

#matrix(
  ([科目], [4月末／円], [5月末／円]),
  april
    .balance
    .enumerate()
    .filter(((n, r)) => (
      int(r.as_of_JPY) != 0 or int(may.balance.at(n).as_of_JPY) != 0
    ))
    .map(((n, r)) => (
      r.account,
      ny(r.as_of_JPY),
      ny(may.balance.at(n).as_of_JPY),
    )),
)
5月には売上がなかった。仕入請求差額 1,200 円が5月の損失で、設立以来の earnings は $50000-1200=48800$ 円となる。銀行残高は $310000+120000-217200=212800$ 円である。5月の決済を4月の profit に入れてはならない。

== 締めた日をもう一度読む

```sh
mise run erp report cycle.db 2026-04-30 trial
mise run erp report cycle.db 2026-04-30 audit
mise run erp account cycle.db 2026-05-31 2000
mise run erp trace cycle.db PAY-K
```

`close` は指定月末までの日付で新規転記することを止める。過去日付の照会では、その日に成立していた消込だけを適用する。5月時点の「現在未消込」フラグを4月の抽出条件に加えると、4月の債権が誤って消えてしまう。これが消込にも日付を持たせる第一の理由である。

`audit` は G/L の signed balance と明細から独立に導いた金額を照合する。以下の二列は同じ日付における別々の問いへの答えである。棚卸資産の存在や売掛金の実在性は、この等式だけからは分からない。倉庫での実査や送金通知という外部の証拠が要る。

#matrix(([照合対象], [G/L／円], [補助明細／円]), april.audit.map(r => (
  r.control,
  ny(r.general_ledger_JPY),
  ny(r.independent_detail_JPY),
)))

= 誰がどの請求を支払ったか

#note(
  [監査演習],
  [BIRCH の送金通知には「AR-B を全額支払う」とある。担当者の帳簿では、同額の AR-C が消し込まれた。試算表、取引先残高、未消込一覧のどれから誤りを発見できるか。],
)

別の DB に4月を再現する。2026-05-01に BIRCH にさらに二台を出荷し、二枚目の請求 AR-C を起こす。二枚の額面はいずれも 64,000 円であり、AR-C の期日は2026-05-15である。

```sh
mise run erp init audit.db
mise run erp run audit.db cases/month-one.erp
mise run erp run audit.db cases/wrong-clearing.erp
mise run erp report audit.db 2026-05-20 aging
mise run erp trace audit.db BAD-MATCH
```

*解*　cash の入金先も得意先も正しいので、trial balance と BIRCH の正味残高は一致する。一覧では AR-B が残り、AR-C が消えている。送金通知と突き合わせると誤りが定まる。元の入金そのものは正しい。#term("reset-clearing") を行い、開いた二枚のうち AR-B を正しく指定する。

```sh
mise run erp run audit.db cases/reset-clearing.erp
mise run erp report audit.db 2026-05-21 aging
mise run erp trace audit.db APPLY-B
```

今度は AR-C が残り、2026-05-21時点で6日経過している。訂正後も20日付の照会は訂正前の状態を返す。訂正は過去の一覧を上書きしてはならない。

*別問*　入金を別の得意先 ASTER に記帳していた場合はどうか。新しい DB に4月を再現し、`cases/wrong-customer.erp` と `cases/correct-customer.erp` を順に適用せよ。前者では BIRCH の AR-B と銀行の送金通知を照合し、後者では `trace` で REV が参照する WRONG を調べる。得意先の記帳自体を直す場合には、誤った入金の reversal と正しい入金の再転記が要る。その前に消込があれば reset が先になる。

== 実装の不変条件

一つの業務事象について、文書ヘッダ、G/L 明細、数量移動、補助明細の更新を一つの SQLite transaction に入れる。第一の部品を払出してから第二の部品が不足していると判明したとき、第一の払出も取り消される。同じ入力が二つの端末から到着したときは、先に書込み権を得た transaction が完了してから後の transaction が ID を照合する。この規則で、相手が応答を受け取れなかった後の再送も処理できる。

帳簿を読む側では、複数の表を一つの read transaction 内で取得する。二つの科目を照会する間に一件の仕訳が転記されても、その仕訳が一方の科目にだけ現れることはない。この通し例の対象は一社・一通貨のローカル帳簿である。データベース管理者による直接編集を防止する署名付きの監査証跡、権限分離、税申告の承認は本書の実装の範囲外である。

#note(
  [検算],
  [`mise run check` は、設例と異なる数量・売価を使った計算、入金の再送、期間の境界および Lean の定理を検査する。人が見積もった結果と、同じプログラムを二度走らせて一致した結果とは、検算としての意味が異なる。],
)
