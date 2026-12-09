#import "style.typ": *
#import "terms.typ": term

= 経理の机に届く三枚の証憑 <finance-desk>

2026-06-03に修理業者から一枚の invoice が届いた。伝票の日付は2026-05-31、支払期日は2026-06-12、金額は 48,000 円である。発注書がなく、修理完了の署名も見当たらない。別の得意先からは点検料 30,000 円の送金通知が届いた。通帳の入金額は 29,700 円である。この章では単独の6月帳簿を作り、三枚の証憑を順に突き合わせる。

```sh
mise run erp init desk.db
mise run erp run desk.db cases/finance-desk.erp
mise run erp report desk.db 2026-06-12 paylist
mise run erp report desk.db 2026-06-06 bank
mise run erp trace desk.db MATCH-02
```

新しく一件を入力するときは `post` の位置を `simulate` として同じ日付・番号・引数を与えれば、その時点の記帳規則による予定明細を調べられる。画面では「伝票を転記」で証憑を入力し「転記をシミュレート」を選ぶ。借方と貸方を原本と比較し、必要なら訂正してから「帳簿に転記」を実行する。シミュレーションは入力時点の取引を最後に取り消すため、伝票番号・消込・在庫を消費しない。別の担当者が先に転記すれば、本転記の際にはその時点の残高で再検査する。SAP Public Edition の Post General Journal Entries（F0718）や仕入先請求の Simulate でも、転記前に勘定の動きを調べることができる。SAP の Park は後で処理できるように保存する操作である。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/950f8054747b053de10000000a441470.html")[SAP Help, Post General Journal Entries] ／ #link("https://learning.sap.com/courses/implementing-sap-s-4hana-cloud-public-edition-sourcing-and-procurement/carrying-out-procurement-of-services-process-steps_d7e7ed75-95a3-4392-a4eb-ef66728bdad7")[SAP Learning, Procurement of Services]

== 支払期限と支払の可否

invoice FX-82 の修理費には固定的な purchase order がない。この設例では2026-06-03に提供済みの役務を担当者が確認し、Operating expenses を debit、Trade payables を credit とした。2026-05-31は証憑の発行日、2026-06-03は本例の posting date、2026-06-12は契約上の due date である。実務では役務の提供時期や月末の未払計上を証憑と照合して期間帰属を決める。この実験で採用した日を一律の計上基準にすることはできない。

invoice を記帳した翌日、担当者は支払承認の証跡がそろうまで payment block を置いた。2026-06-12の `paylist` には支払予定額 48,000 円とともに `blocked` が出る。債務の存在、期日の到来、支払いの承認はそれぞれ別の事実である。block を付けても G/L 残高と due date は変わらない。2026-06-13に証憑が届き、担当者は release の理由を記録してから支払った。同じ照会を2026-06-12現在で再実行すれば block と当時の理由が再現される。

#note(
  [問],
  [同じ仕入先が同じ FX-82 を再送した。社内の伝票 ID を変えて入力すると、二重計上できるか。別の仕入先が偶然同じ番号を付けていたらどうか。],
)

*解*　本書の直接入力では invoice の系列、取引先、外部番号の組を一意とする。再送は新しい社内 ID でも拒否される。別の仕入先の同番号は異なる証憑として記帳できる。SAP の直接請求では、発注参照がないため offsetting account を担当者が指定する場合がある。本書の対象は役務費用であり、対応する G/L account を Operating expenses に固定した。
#link(
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/7f6fb6531de6b64ce10000000a174cb4.html",
)[SAP Help · Direct Posting]

== 入金消込と銀行照合

2026-06-06に CORAL の 30,000 円を記帳した。これは invoice FEE の全額に対応するので、その日付で FEE と RECEIVED を消し込める。翌日の bank statement には B002 という参照番号で一行 29,700 円がある。差額が手数料であることは、ここでは銀行の明細で確認済みとする。数字が 300 円違うという所見だけでは、その性質は定まらない。

#matrix(
  ([記録], [普通預金の増減／円], [独立した証拠]),
  (
    ([RECEIVED], [+30,000], [CORAL の送金通知]),
    ([BANK-FEE], [−300], [銀行の手数料明細]),
    ([ST-02], [+29,700], [銀行取引明細 B002]),
  ),
)
最初の二行は book 側、最後の一行は bank 側である。この三つをすべて G/L に転記すれば入金を二重に記帳してしまう。ここでは bank statement 行を照合の対象として読み、G/L には加えない。対応付けを $m$、book 側の符号付き明細を $b_i$、bank 側の一行を $s$ とすれば、採用した照合条件は
$ sum_(i in m) b_i = s. $
300 円の手数料を考慮すると $30000-300=29700$ である。すでに使った明細は別の対応に使えない。同額の振込が複数あれば、この式だけでは対応が一意にならない。

`report ... bank` には未照合の bank 側・book 側の行が残る。2026-06-06現在には RECEIVED があり、2026-06-07の照合後には消える。誤った組を選んだときは `unmatch` でその対応を戻す。得意先の消込を戻す `reset` と、book 上の金額を反対転記する `reverse` とは異なる操作である。SAP の *Manage Bank Statements* は明細の登録・転記を、*Reprocess Bank Statement Items* は自動消込できなかった明細の再処理を扱う。本書の照合は、明細が証憑として取り込まれた後の一段階を実装している。
#link(
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/e042e6cb0bae4718ba0e025825f73e88.html",
)[SAP Help · Bank Statement Processing]

== 手入力する勘定、明細から導く勘定

BANK-FEE の journal voucher は `5100 D 300 1000 C 300` と入力する。一つの voucher に三行以上を指定してもよい。正の金額を各行に置き、debit を D、credit を C で指定する。二つの合計が一致しなければ全体を取り消す。誤りが見つかった場合は、原 voucher の番号を付した reversal を一枚追加する。

本書で手入力できる勘定は Bank、Share capital、Sales revenue、Operating expenses である。たとえば Trade receivables に直接 debit すれば、取引先と invoice を欠いたまま統制勘定の残高だけが増える。したがって `journal` 経由の転記を禁止し、`ar-invoice` で得意先明細と G/L 明細を同時に作る。#term("reconciliation-account") に対するこの制約は、どの入力順で照合の等式が壊れ得るかを調べると理解しやすい。

*検算*　6月末の bank は $300000+30000-300-48000=281700$ 円、当月の profit は $30000-300-48000=-18300$ 円。修理業者の未払いと CORAL の未回収はともに零である。証憑 FX-82 の代金を2026-06-12に振り込んだと記録することは、残高の式だけなら可能である。ところが当時の支払承認という条件に反する。金額の整合と手続の整合をそれぞれ検査する必要がある。

== 値引きの証憑と早期支払の条件

仕入先の請求額は 100,000 円であった。後日、役務の価格に 10,000 円の訂正が入り、#term("credit-memo") RED-4 が届いた。支払条件は、2026-09-01を baseline date とし、10日以内に支払えば 2%、20日以内なら 1%、それ以降は割引なしである。期日と率は契約で決まる。請求額を減らす文書と、期日前の支払を条件とする割引とは、出所が異なる。

```sh
mise run erp init terms.db
mise run erp run terms.db cases/payment-differences.erp
mise run erp report terms.db 2026-09-03 paylist
mise run erp report terms.db 2026-09-03 terms
mise run erp trace terms.db PAY
```

RED-4 を受けた時点で、仕入先への正味の債務は $100000-10000=90000$ 円である。2026-09-11は起算日の10日後で、第一段階の最終日を含む。支払額は $90000 - 90000 times 0.02 = 88200$ 円となる。2026-09-12に同じ invoice を支払う場合、第二段階に移るので 89,100 円である。2026-09-22なら 90,000 円の全額を要する。日数は契約の暦日を加算し、営業日への繰延は行わない。

`terms` の率の単位は basis point であり、100 basis points が 1% に当たる。一段階または二段階を指定できる。割引額の算定は未決済の対象 credit を差し引いた基礎額に率を掛けて一度だけ円単位に四捨五入する。ここでは総額で請求を計上し、割引を決済時に認識する。役務の購入では費用を、役務の販売では収益を減額する。SAP の割引専用勘定への自動転記、税額の補正、純額法の転記先とは区別して照合する。

*問*　別の得意先に 50,000 円を請求し、起算日が2026-09-12で同じ二段階の条件を約した。2026-09-23の入金 49,500 円で元の請求を消し込めるか。割引条件を取り交わしていなければどうか。

*解*　11日目なので第二段階の 1% が適用され、差額 500 円は割引として説明できる。bank に 49,500 円、売上の控除に 500 円を debit、Trade receivables に 50,000 円を credit する。条件の証憑がないときは 500 円を残す partial payment もありうる。金額が条件に当てはまるという観察だけで契約の存在は証明できない。

自転車の受入後に請求書の単価のみが訂正された場合、本書の `credit-note` は standard price による在庫数量・単価を保ち、対応する部分を Purchase price variance で処理する。SAP の発注参照で類似する処理は #term("subsequent-credit") である。数量を伴う返品には別の物流上の証憑と goods movement が要る。
#link(
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/e170b6531de6b64ce10000000a174cb4.html?version=2608",
)[SAP Help · Subsequent Debits / Subsequent Credits]

== 発注十個、入荷十個、請求九個 <partial-bills>

車輪の standard price は一個 3,000 円、7月の purchase order に記載された単価は 3,200 円である。十個の発注に対し、5日に六個、15日に四個が着いた。最初の六個のうち四個に対する仕入請求を2026-07-06に受けた。7月末の inventory に数量差はあるか。GR/IR に残るのはいくらか。

入荷数量を $q$、標準単価を $s$、発注単価を $p$ とする。入荷時に Raw materials に $q s$ を debit し、GR/IR に $q p$ を credit する。差 $q(p-s)$ の借方記入が purchase price variance となる。差が負なら貸方である。次に、入荷のうち $k$ 個分の税抜請求額を $a$ とする。請求時には GR/IR を $k p$ だけ debit し、差 $a-k p$ を価格差として記録する。全量を請求し終えたとき、入荷時と請求時の価格差の和は $sum a - q s$ となる。途中では $p$ が欠かせない。

#matrix(
  ([基準日], [入荷済個数], [請求済個数], [未請求個数], [GR/IR 貸方]),
  (
    ([7 月 5 日], [6], [0], [6], [19,200]),
    ([7 月 6 日], [6], [4], [2], [6,400]),
    ([7 月 31 日], [10], [4], [6], [19,200]),
    ([8 月 3 日], [10], [9], [1], [3,200]),
  ),
)

7月末の六個の内訳は、最初の入荷の残り二個と次の入荷の四個である。供給者への未払いと、入荷済み未請求の義務を混同すると、すでに買掛金に移した四個まで GR/IR に含めてしまう。発注単位で数量を合わせた後、入荷番号に戻る。

*定義.*　#term("purchase-order-history") は発注明細を参照して記録された取引の列である。本例では一つの発注に一品目を記録する。

#block(breakable: false)[
  入庫伝票 $r$ につき、基準日 $t$ までの入庫数を $G(r,t)$、請求済数量を $I(r,t)$、GR/IR 整備済数量を $M(r,t)$ と置く。整備の取消はその数量を負で数える。発注単価 $p$ が一定のとき、この発注明細に帰属する GR/IR 貸方残高は
  $ p sum_r (G(r,t) - I(r,t) - M(r,t)). $
]
7月31日の PO-7 では $M(r,t)=0$ であり、貸方残高は $3200 ((6-4)+(4-0))=19200$ 円である。8月2日には DOCK-1 の残数量が零になる。支払保留となった AP-81 も、受領して計上した請求書なので $I(r,t)$ に含める。

S/4HANA Cloud Public Edition 2608 の照会例では、*Display Purchase Order - Advanced*（ME23N）から発注を開く。S/4HANA 2025 FPS02 の CDS view `I_PurchaseOrderHistoryAPI01` は発注明細を単位として入庫や請求書受領などの履歴を返す。ERP Lab の発注履歴は入庫、請求、GR/IR 整備とその取消を対象とする。業務端末で `ME23N PO-7 2026-08-02` を入力し、AP-81 の数量とその仕訳を照合せよ。
#link("https://help.sap.com/doc/b18f97ae97b66b6885b301a9337aa0aa/2608/en-US/6DI_S4CLD2608_BPD_EN_DE.pdf#page=56")[SAP・2608 の標準業務例 6DI]　#link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/ee6ff9b281d8448f96b4fe6c89f2bdc8/1c5ef1f414f74b1bba6967346c59c1d6.html")[SAP Help · Purchase Order History]

```sh
mise run erp init dock.db
mise run erp run dock.db cases/partial-invoices.erp
mise run erp report dock.db 2026-07-31 grir
mise run erp report dock.db 2026-08-03 purchases
mise run erp report dock.db 2026-08-02 purchase-history
mise run erp report dock.db 2026-08-04 invoice-check
mise run erp report dock.db 2026-08-05 paylist
```

*支払保留の境界*　発注には税抜価格の上振れを 5% まで認める約定がある。四個に対する 13,440 円の請求は $13440=4 times 3200 times 1.05$ であり、上限に等しい。7月の AP-71 に保留は付かない。二個に対する8月の AP-81 は税抜 6,750 円である。上限 6,720 円を超えるため、債務 7,256 円（税 506 円を含む）は計上されるが、支払には保留が付く。2026-08-05に購買担当から契約修正の証拠が届く。解除後の支払日を調べ、数量・在庫・価格差のどれがその支払日に動くか説明せよ。

*解*　6日の支払では Bank と Trade payables がそれぞれ 7,256 円減る。数量は入荷伝票、価格差は入荷伝票と請求伝票で決まっていた。`invoice-check` の initial_block は受理時の判断、`paylist` の status は基準日の支払可否を示す。保留を解除した後も前者には理由が残る。

SAP S/4HANA Cloud Public Edition の purchase order item には `InvoiceIsGoodsReceiptBased` がある。仕入先請求の参照元と残数量を確認するときは、この発注明細の設定も調べる。SAP で release を行うには該当する権限を要し、手動解除や再検査には別の経路がある。ERP Lab の数量は入荷済みを上限とし、価格については各発注に指定した一つの上側許容率を評価する。Odoo 19.0 の Received quantities と 3-way matching についても、発注数量を基準にした請求との違いを読むことができる。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/33192c1211354eed9e40fac66e55fcc1.html")[SAP Help, Purchase Order Item] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/ea000f40b88b4ff6b75e630aa2cf0e39.html")[SAP Help, Releasing Invoices] ／ #link("https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/purchase/manage_deals/manage.html")[Odoo, Manage vendor bills]

== 督促提案は時点をもつ

同じ得意先に、三万円と八千円の請求があり、ともに2026-04-02が支払期日である。後者については納品の争いがある。2026-04-09の朝に作った督促案は前者を候補とした。午後、同じ得意先から一万円の入金が届いた。朝の案に載った三万円をそのまま通知してよいだろうか。

*定義（この会社の手続）*　#term("dunning-proposal")は、作成時に開いている請求、それぞれの判定、用いた証憑を組にした記録である。#term("dunning-notice")を発行したとき、対象となった請求の通知履歴が一件増える。帳簿の残高はこの発行によって変わらない。本例では発行をローカルの記録として扱う。

期日から基準日までの日数を $t$ とする。この会社の三段階の期限を 7 日、21 日、35 日と定める。到達した期限の個数を $s(t)$、同じ原請求への最終通知の段階を $l$（初回は 0）とすれば、提案の段階は $min(s(t), l+1)$ である。次の通知には前回から 14 日以上を要し、一度発行した段階を繰り返さない。未充当の貸方明細があれば得意先の国内請求を照会に回す。納品に争いがある明細には理由付きの保留を付ける。外貨請求は別途照会とする。

#table(
  columns: (auto, 1fr, 1.4fr),
  table.header([*作成日*], [*三万円の請求から引き継いだ明細*], [*判定の根拠*]),
  [2026-04-08], [INV-A　30,000 円], [期日後 6 日、猶予内],
  [2026-04-09朝], [INV-A　30,000 円], [7 日目、段階 1 の候補],
  [2026-04-09午後], [INV-A　30,000 円], [未充当の入金 10,000 円を照会],
  [2026-04-10], [REST　20,000 円], [送金案内に従い残余明細を作成、初回通知],
  [2026-04-23], [REST　20,000 円], [期日後 21 日、前回から 13 日],
  [2026-04-24], [REST　20,000 円], [前回から 14 日、段階 2 の通知],
  [2026-05-08], [REST　20,000 円], [期日後 36 日、段階 3 の通知],
)

*問*　2026-05-11に争いが解決した八千円の請求に初めて通知を出す。段階を求めよ。また、2026-04-09朝の提案が、同日午後の入金後も朝の金額を表示する理由を述べよ。

*解*　八千円の請求には既発行の通知がないので $l=0$ であり、段階は 1 である。9日朝の提案には作成時の明細と金額を保存してある。その後の入金は別伝票である。台帳に通知を記録するときは、当日中でも明細番号・金額・保留・未充当の貸方を再照合する。午後に届いた入金で朝の提案は発行条件を失う。入金を原請求に結び付けて残余明細を作れば、二万円と元の期日をもってあらためて判定できる。

```sh
mise run erp init letters.db
mise run erp run letters.db cases/dunning.erp
mise run erp report letters.db 2026-04-09 dunning-history
mise run erp trace letters.db AFTERNOON
mise run erp report letters.db 2026-05-11 dunning-history
```

SAP の *My Dunning Proposals*（F2435）では担当者に割り当てられた取引先について提案を作成し、通知の保留を確認して送付へ進む。画面でフィルタした後も、送付対象には提案内の保留されていない通知全体が含まれうる。本例のしきい値と一請求ごとの段階は演習会社の約定である。実機では dunning procedure の段階・日数・金額の設定、取引先のマスタ、提案の対象を記録してから判定する。#link("https://learning.sap.com/courses/closing-activities-in-receivables-management/executing-the-dunning-process_d355e4f8-e5cc-485e-b887-3a3ad51ca0a1")[SAP Learning, Executing the Dunning Process] ／ #link("https://learning.sap.com/courses/configuring-additional-settings-in-financial-accounting-in-sap-s-4hana/configuring-the-dunning-program")[SAP Learning, Configuring the Dunning Program]

#include "payment-run.typ"

#include "bank-statement.typ"

#include "cash-pooling.typ"

#pagebreak(weak: true)
== 残高が零でも未消込の五行 <gl-zero-group>

*定義.*　#term("open-item-management")を行う勘定では、仕訳の各行に消込の履歴が付く。基準日 $t$ までに転記された行のうち、その日に有効な消込関係を持たないものの集合を $U_t$ とする。転記日における状態と月末における状態は、同じ行についても異なりうる。

発注明細 $p$ に属する $U_t$ の行を $U_(t) (p)$、各行 $i$ の借方正の金額を $x_i$ と書く。円建ての本例で #term("automatic-clearing") の候補になる条件は
$ U_(t) (p) != emptyset quad "かつ" quad sum_(i in U_(t) (p)) x_i=0 $
である。実行するとこの集合のすべての行に同じ消込伝票が付く。集合から取り除いた行の総和が零であるから、未消込額の合計は実行の前後で等しい。一方、未消込件数は $|U_(t) (p)|$ だけ減る。残高だけから消込の実行日を求めることはできない。この二つの主張を Lean の `OpenItemClearing.clear_group` と `zero_amount_does_not_determine_open_count` に収めた。

*例.*　車輪一個の発注単価は 3,200 円である。PO-A で五個を三個と二個に分けて入庫する。勘定 2100 の貸方に 9,600 円と 6,400 円が立つ。請求書は二個、一個、二個に分かれ、7月31日までに借方へ合計 16,000 円が立つ。同じ仕入先への PO-B でも五個を受け入れたが、その請求書はまだ届いていない。
#table(
  columns: (1fr, auto, auto, auto),
  table.header([*基準日*], [*PO-A 未消込件数*], [*PO-A 純額*], [*PO-B 純額*]),
  [2026-07-31], [5], [0 円], [−16,000 円],
  [2026-08-01（CLR-A）], [0], [0 円], [−16,000 円],
  [2026-08-03（RESET-A）], [5], [0 円], [−16,000 円],
  [2026-08-04（CLR-A2）], [0], [0 円], [−16,000 円],
)

*照会.*　`F2217 2100 OPEN 2026-07-31 0L PO-A` で五行を確かめよ。基準日を8月1日、状態を CLEARED に変え、消込伝票の参照元を調べよ。8月3日の取消で動くのは消込関係である。入庫や請求の元伝票、在庫数量および仕入先への債務は残る。すでに入庫と請求が対応しているこの発注明細に、差額を処理するための MR11 の仕訳を追加する理由はない。

SAP S/4HANA Cloud Public Edition の F2217 は G/L view による照会であり、未消込管理対象の勘定について基準日の状態で明細を選べる。全明細の照会には転記日の範囲も指定できる。SAP S/4HANA の標準の GR/IR 消込では、F.13 が発注番号と発注明細番号によるグループの残高を調べる。教材では SAP GUI の取引コード FBL3N と Fiori のアプリ ID F2217 から同じ演習用明細を開く。一発注につき一明細、会社通貨 JPY とし、F.13 で選んだ一組の明細をテスト実行の後に消し込む。#link("https://help.sap.com/docs/r/0fa84c9d9c634132b7c4abb9ffdd8f06/latest/en-US/bd874158706b9144e10000000a4450e5.html")[SAP Help, Display Line Items in General Ledger] ／ #link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/651d8af3ea974ad1a4d74449122c620e/f47fd1538cdf4608e10000000a174cb4.html")[GR/IR Clearing Account]


```sh
mise run erp init glitems.db
mise run erp run glitems.db cases/gl-clearing.erp
mise run erp gl-items glitems.db 2026-07-31 2100 OPEN 0L - PO-A
mise run erp gl-items glitems.db 2026-08-01 2100 CLEARED 0L - PO-A
mise run erp report glitems.db 2026-08-03 gl-clear-proposal
```
