#import "style.typ": matrix
#import "terms.typ": term

== 銀行が記帳した日と帳簿に取り込んだ日 <case-statement-import>

2026-06-02、CORAL の役務代金30,000円が入った。銀行の #term("booking-date") は2日、#term("value-date") は3日である。銀行は3日に手数料300円を差し引いた。明細表63番が経理に届いたのは4日である。この1日の違いは、3日現在の照合票を読み返すときに問題になる。

#matrix(
  ([明細表], [期首記帳残高], [明細の符号付合計], [期末記帳残高]),
  (
    ([62], [0], [+100,000], [100,000]),
    ([63], [100,000], [+30,000 − 300], [129,700]),
  ),
)
銀行の明細で CRDT は口座名義人にとっての増加、DBIT は減少を表す。当社の asset である Bank 勘定では入金を debit に記入する。したがって銀行明細の CRDT を自社の credit と読み替えると符号を誤る。

*検算.*　明細 $i$ の符号付金額を $a_i$、初めと終わりの記帳残高を $B_0,B_1$ とすれば、$B_1=B_0+sum_i a_i$ が必要である。本演習はこれに加え、一つ前の明細表の期末残高に次の期首残高を照合する。この二式だけでは、同額の二つの入金のうちどちらがどの invoice を決済したかは決まらない。

```sh
mise run erp init feed.db
mise run erp run feed.db cases/bank-file-books.erp
mise run erp bank-file feed.db 2026-06-03 cases/bank-opening.xml post
mise run erp bank-file feed.db 2026-06-04 cases/bank-day.xml preview
mise run erp bank-file feed.db 2026-06-04 cases/bank-day.xml post
mise run erp report feed.db 2026-06-03 bank-files
mise run erp report feed.db 2026-06-04 bank-files
mise run erp post feed.db 2026-06-04 M1 reconcile BS-2026-06-01-62.1 OPEN
mise run erp post feed.db 2026-06-04 M2 reconcile BS-2026-06-03-63.1 RECEIPT
mise run erp post feed.db 2026-06-04 M3 reconcile BS-2026-06-03-63.2 FEE
mise run erp report feed.db 2026-06-04 bank
```

*答.*　明細表62番の一点は出資金100,000円に対応する。63番の一点目は入金30,000円、二点目は手数料300円に対応する。3日現在の取込台帳には62番だけがある。63番を4日に取り込んで照合しても、売掛金、Bank、手数料の残高は動かない。三照合後の `bank` に未突合の行はない。

*取込の境界.*　標本は ISO 20022 の camt.053.001.08 で、二通とも公開されている同版の XML Schema で検証した。各社の帳簿は自社の円口座（工場は L001-JPY、親会社は H001-JPY）を照合する。取込単位は1ファイル1明細表、ページ分割のない BOOK 明細である。#term("electronic-sequence-number") は先頭の任意の番号から連続させる。OPBD と CLBD は各一件、取引の金額は各 Ntry の Amt から一度だけ取る。銀行の参照番号には英数字・ハイフン・アンダースコア・ピリオドを使う。`preview` は同じ検査を行って保存前に戻す。`post` はヘッダと全件を一括で保存する。明細が再送されても、同一の識別子と取込項目なら元の取込記録を返す。演習画面では「決算レビュー」から「銀行明細ファイル」を選んで試せる。#link("https://www.iso20022.org/sites/default/files/documents/messages/mdr_part_2/ISO20022_MDRPart2_BankToCustomerCashManagement_2018_2019_v1_0.pdf")[ISO 20022 · Bank-to-Customer Cash Management] ／ #link("https://www.rabobank.com/products/manage-my-trade-and-cash/transaction-banking/swift-for-corporates/Downloads")[Rabobank · XSD files for validation]

*SAP での照会.*　Public Edition 2608 のドイツ向け Best Practices 1EG では、F1680（Manage Incoming Payment Files）で形式を指定して取り込み、明細件数と取込ログを読む。F1564（Manage Bank Statements）では該当口座と明細表から記帳の状態をたどる。実機での後続処理は posting rule と勘定設定に依存する。同じファイルについて、銀行の記帳日、帳簿に採用した転記日、銀行明細の処理状況をそれぞれ控えよ。#link("https://help.sap.com/docs/s4hana-cloud-best-practices/bank-integration-with-file-interface-1eg-de/camt-053-format?version=2608")[SAP · camt.053 Format] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/5481c611480e4c23bf49e3af651d8e4d.html")[SAP · How to Create a Format Mapping]

*実習　資金集中の銀行証憑.*　工場 L001 の円口座に100,000円、親会社 H001 の円口座に30,000円ある。10月31日に工場から親会社へ80,000円を振り替えた。両社の銀行が通知した期末記帳残高はそれぞれ $100000 - 80000 = 20000$ 円、$30000 + 80000 = 110000$ 円である。

通常の業務端末で、まず工場に `POST 2026-10-31 S pool-lend H001 SW-31 80000` を記帳し、親会社にはまだ借入を記帳しない。各社で `FF_5` または `F1680` を開き、10月31日の教材例を選ぶ。11月1日を取込日として検査・登録せよ。`F1564 2026-10-31` と `F1564 2026-11-01` の照会結果を比べよ。

後者から銀行照合表を開く。比較するのは同じ10月31日付の期末残高である。工場の差額（銀行引く帳簿）は0円、親会社は80,000円となる。親会社に11月1日付で借入を記帳すると、その日の帳簿残高はいくらか。10月31日の差額はどうなるか。工場では `POST 2026-11-01 M reconcile BS-2026-10-31-103.1 S` を実行し、SW-31 に属する二行の照合伝票番号を確かめよ。差額は変わらず、二行が未照合から照合済みに移る。

=== 同額の出金を見分ける <case-wrong-bank-match>

*問.*　銀行明細一行の符号付金額を $s$、預金仕訳の集合 $J$ のうち伝票 $j$ の符号付金額を $a(j)$ とする。照合先 $A subset.eq J$ は $sum_(j in A) a(j)=s$ を満たす。この条件で $A$ は一意に定まるか。

貸付 L22 と L35 の預金仕訳がともに $-40000$ 円であれば、出金40,000円に対する解は少なくとも二つある。銀行の取引通知に #term("account-servicer-reference") DEBIT-32 と顧客参照 SW-32 が記されている。元の振替参照が SW-32 である方を求めよ。また、30,000円の入金と300円の手数料が別伝票で記帳され、銀行には29,700円の一行で現れたとき、その一行に対応する集合を示せ。

手数料の計上を確かめるには、対応する各伝票の借方と貸方を読む。費用 300 円を借方、預金 300 円を貸方とする伝票がその根拠である。第三者が同じ仕訳を引き直せるよう、会社コード、会計年度、会計伝票番号を記せ。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/c0c54048d35849128be8e872df5bea6d/deb6481153924d84845189c6827f68a4.html")[SAP · Accounting Document]

「銀行照合の訂正」では `F1520` で候補を選ぶ。SAP の Reprocess Bank Statement Items は自動転記・消込が完了しなかった明細の再処理に用いられ、債権債務の未消込明細や G/L 勘定への割当も扱う。本問の操作が記録するのは、既存の預金仕訳と銀行明細の対応である。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/031c345485b84c8c94265be9ef61d3a8/bc1fe656fe590950e10000000a44147b.html")[SAP · Reprocess Bank Statement Items]

=== 日末残高の差をどの日に帰属させるか

*定義.*　明細表の期末日を $d$、照会基準日を $t$ とし、$d <= t$ とする。$S_d$ は $t$ までに受領した $d$ 日末の銀行残高、$G_d$ は同じ口座に対応する預金勘定の日末残高である。同じ期末日の明細表が複数あれば、最後の通番の期末残高を採る。該当する明細表がなければ $S_d$ は未確定であり、差額 $S_d-G_d$ も決まらない。

*命題.*　日 $u$ の預金仕訳の符号付合計を $a_u$ とすれば $G_t = G_d + sum_(d < u <= t) a_u$ である。実際、各日の預金増減は $G_u$ とその前日の残高との差に等しく、日ごとに加えると中間の残高は相殺する。明細と仕訳の対応を記録しても、この和の項は変わらない。

*問.*　6月4日現在で6月1日の明細表62番を調べよ。銀行残高と帳簿残高は各100,000円である。照合伝票を一件も登録していないとき、差額と未照合明細件数はいくらか。2日の入金30,000円と3日の手数料300円を用い、4日の帳簿残高を求めよ。

*答.*　差額は0円、未照合は1件、4日の帳簿残高は129,700円である。親会社が10月31日の振替入金80,000円を11月1日付で記帳した例では、10月31日の差額は80,000円のまま残る。11月1日の銀行残高を確定するには、その日を期末とする銀行明細が要る。

同じ明細表63番について、照会基準日だけを一日進めた結果を掲げる。6月3日にも帳簿残高は求められる。銀行残高との比較には翌日の受付を待つ。

#matrix(
  ([照会基準日 $t$], [明細の期末日 $d$], [銀行 $S_d$], [帳簿 $G_d$], [差額]),
  (
    ([2026-06-03], [2026-06-03], [未受領], [129,700], [未確定]),
    ([2026-06-04], [2026-06-03], [129,700], [129,700], [0]),
  ),
)

SAP S/4HANA Cloud Public Edition 2608 の *Bank Statement Monitor*（F6388）では口座と基準日を指定し、日末明細の状態を当日または過去14日について調べる。実機の監視項目は口座設定に従う。教材の `F6388 2026-06-04 2026-06-01` は受領済み明細と預金勘定1000を比較し、期末後の仕訳から元伝票を開く。受領予定カレンダーを置かないため、明細表がない日を遅延とは判定しない。#link("https://help.sap.com/docs/s4hana-cloud-best-practices/advanced-cash-operations-j78-gb/bank-statement-monitor?version=2608")[SAP · Bank Statement Monitor（J78）]
