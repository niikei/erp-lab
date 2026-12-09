#import "terms.typ": term
#import "style.typ": matrix

#pagebreak(weak: true)
== 工場の余資を親会社へ集める <case-pool-statement>

*定義.*　#term("cash-pooling") とは、複数口座の流動性を一体として管理する取決めをいう。#term("physical-cash-pooling") では口座間を資金が移る。#term("notional-pooling") では銀行が利息計算上の残高を集約する。後者で利息を計算しただけなら、各社の銀行明細に元本の振替は生じない。#link("https://www.business.hsbc.com/en-gb/products/liquidity-and-investments")[HSBC, Liquidity and Investments]

2026-10-30、工場子会社の預金は100,000円、親会社の預金は30,000円であった。工場は材料代に備えて20,000円を手元に残す。親会社が資金を借り、双方の銀行が同日に振替を記帳する契約とする。既存の貸借、利息、手数料はこの例にはない。

*命題.*　子口座の残高を $B$、目標を $T$ とする。双方向の振替を許し、限度額や資金不足がなければ、子から親への符号付き振替額は $s=B-T$ である。実行後の二口座の残高は $(B-s,H+s)$ であるから、二社の預金総額 $B+H$ は保存される。$T=0$ の場合を zero balancing という。$B<T$ ならば逆方向の補填を要する。一方向の契約では逆方向の指図を作れない。

#matrix(
  ([帳簿], [Debit], [Credit]),
  (
    ([工場子会社], [Due from parent　80,000], [Bank　80,000]),
    ([親会社], [Bank　80,000], [Due to subsidiary　80,000]),
  ),
)
工場の単体帳簿には貸付金が残る。親会社の単体帳簿には借入金が残る。連結時に同一契約の債権と債務を相殺消去すると預金130,000円が残る。売上も費用も生じない。同一法人の二口座間の直接振替なら相手勘定も自社の預金である。借入金を後日返済する場合は既存債務を取り崩す。

*照合.*　2026-10-31、共通参照 SW-31 の出金80,000円と入金80,000円が届いた。価値日、通貨、双方の口座、参照番号を照合し、各法人で一件ずつ記帳する。片側の通知しか届いていない時点では、指図の状況と反対側の銀行明細を照会する。同額という一条件では、一つの振替の両端とは決まらない。

```sh
mise run erp init pool-plant.db L001
mise run erp init pool-parent.db H001
mise run erp post pool-plant.db 2026-10-30 OPEN capital 100000
mise run erp post pool-parent.db 2026-10-30 OPEN capital 30000
mise run erp post pool-plant.db 2026-10-31 S pool-lend HQ SW-31 80000
mise run erp post pool-parent.db 2026-10-31 H pool-borrow PLANT SW-31 80000
mise run erp account pool-plant.db 2026-10-31 1160
mise run erp account pool-parent.db 2026-10-31 2160
```

*利息の例.*　別の notional pool に 900,000 円と −535,000 円の残高がある。契約が正味の正残高に単利年率 1%、日数計算を Actual/365 Fixed と定めたとき、1日の受取利息は $(900000-535000) times 0.01 / 365 = 10$ 円である。この計算による元本の増減はゼロである。

*SAP での照会.*　SAP S/4HANA Cloud Public Edition のドイツ向け Best Practices 2U8 では、Manage Cash Pools (Version 2)（F3266A）で header account、subaccount、振替方向、目標残高等を定める。会社が管理するプールの資金集中には Manage Cash Concentration（F3265）を使う。振替案の金額と銀行が実行した金額は別々の証憑から確かめる。本例の科目1160・2160は演習会社の勘定である。#link("https://help.sap.com/docs/s4hana-cloud-best-practices/intercompany-process-for-cash-concentration-2u8-de/manage-cash-pools-version2")[SAP Best Practices 2U8] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/186460fdc35a4b64a713da9bb00deb1e/f7a76f4160db4fe6914262fdd8787e10.html")[SAP Help, Manage Cash Pools (Version 2)]

#pagebreak(weak: true)
== 同じ金額の二件から返済先を選ぶ <pool-return>

2026-10-30と2026-10-31に、工場は親会社へ40,000円ずつ貸し付けた。2026-11-01、親会社は35,000円を返した。返済通知 RET-01 の原振替欄には SW-31B とある。工場の受取銀行の明細番号は CREDIT-91、親会社の仕向銀行の明細番号は DEBIT-48 である。

#matrix(
  ([原振替], [工場の貸付伝票], [親会社の借入伝票], [10月末元本]),
  (
    ([SW-30A], [L21], [H76], [40,000]),
    ([SW-31B], [L22], [H77], [40,000]),
  ),
)

*定義.*　原振替 $j$ の当初元本を $P_j$ とする。日付 $t$ までに $j$ に充当した各元本返済額の和を $R_j(t)$ とすれば、残元本は $P_j-R_j(t)$ である。一件の返済額は当該原振替の直前の残元本以下でなければならない。ここでは利息と為替差額をゼロとする。

*問.*　親会社の担当者が H76 を選んだ。銀行には35,000円の出金があり、二件の残元本の合計は45,000円である。この二つの値から誤りを発見できるか。

*解.*　2026-11-01の正しい残元本の組は $(40000,5000)$ であり、誤った組は $(5000,40000)$ である。その和は等しく、預金から出た額も等しい。返済通知の原振替欄と両社の貸借台帳を突き合わせれば、工場の L22 と親会社の H77 が減るべきことが分かる。工場は Bank を借記し既存の貸付金を貸記する。親会社は既存の借入金を借記し Bank を貸記する。10月末を基準日として再照会すれば、二件とも40,000円である。

*銀行照合表.*　親会社について、銀行明細の符号付き金額の和を $S$、帳簿の預金勘定の借方残高を $G$ とする。期首からの明細がそろい、返済の銀行明細だけを受け付けた時点では、$S = 75000$、$G = 110000$、したがって $S-G = -35000$ である。返済を記帳すると差はゼロになる。この時点でも、銀行明細 DEBIT-48 と返済伝票の対応は未記録である。銀行照合表の二行に同じ照合伝票番号が載った時点で、両者の対応をたどれる。工場側では差の符号が逆になる。演習端末の `BANK HQ 2026-11-01` と `BANK PLANT 2026-11-01` で各段階を比較せよ。

```sh
mise run erp init return-plant.db L001
mise run erp init return-hq.db H001
mise run erp run return-plant.db cases/treasury/return-plant.erp
mise run erp run return-hq.db cases/treasury/return-hq.erp
mise run erp report return-hq.db 2026-10-31 pool-loans
mise run erp post return-hq.db 2026-11-01 RET pool-repay H77 RET-01 35000
mise run erp post return-plant.db 2026-11-01 RET pool-collect L22 RET-01 35000
mise run erp post return-hq.db 2026-11-01 MRET reconcile STRET RET
mise run erp post return-plant.db 2026-11-01 MRET reconcile STRET RET
mise run erp report return-plant.db 2026-11-01 pool-loans
mise run erp report return-plant.db 2026-10-31 pool-loans
```

*実習.*　前節の80,000円の振替を業務端末で再現せよ。工場の会社コードを L001、親会社を H001 とする。L001 で `POST 2026-10-31 S pool-lend H001 SW-31 80000` を入力し、`POOL 2026-10-31` を開く。貸付伝票 S に対応する借入伝票の欄は空いている。次に `COMPANY H001` で会社を替え、`POST 2026-10-31 H pool-borrow L001 SW-31 80000` を記帳する。再び同じ基準日を指定し、両社の伝票から元本を確かめよ。元本の照合は貸手・借手・原振替参照を単位とする。銀行での実行は各社の銀行明細で別に確かめる。

#pagebreak(weak: true)
== 一回の振替案で目標に届く条件 <pool-proposal>

材料代の支払を翌日に控え、工場は親口座から預金の補填を受ける。#term("target-balance") を $T$、基準日現在の工場と親会社の預金残高をそれぞれ $B,H$ とする。ここで作る振替案には効力発生日の銀行明細も確定した会計伝票もまだない。

*契約.*　通貨を円とし、一回の振替下限を $m$、上限を $M$ とする。当座貸越は認めない。子から親への移動を正と定めれば、目標に達するための符号付き振替額は $d=B-T$ である。$d>0$ では工場が、$d<0$ では親会社が資金を出す。送金元の利用可能残高を $A$ とする。本節ではその口座の帳簿残高と零の大きい方を $A$ とする。振替額の絶対値の候補は
$ q = min(abs(d), M, A) $
である。上限を定めない契約では $M$ をこの最小値から除く。方向が許され、かつ $q>=m$ ならば $s=op("sgn")(d) q$、それ以外は $s=0$ とする。

*命題.*　案に従った場合の二社の預金総額は $B+H$ であり、子口座の目標超過額は $d-s$ である。実際、見込残高は $(B-s,H+s)$ である。二成分を加えれば前者を、第一成分から $T$ を引けば後者を得る。$d-s<0$ ならば、不足額は $-(d-s)$ である。

*設例.*　10月30日の工場預金は100,000円、親の預金は30,000円であった。既出の SW-31 が双方で記帳された10月31日には、それぞれ20,000円、110,000円である。新しい目標66,000円、双方向、下限10,000円、上限35,000円とする。$d=-46000$ より $s=-35000$ で、親から工場へ35,000円を移す案を得る。工場に見込む55,000円は目標に11,000円足りない。一回だけという契約の下で、自動的に二件目を加えることはできない。端末で `F3265 2026-10-31` を開き、同じ条件を入れよ。

```sh
mise run erp pool-plan pool-plant.db pool-parent.db 2026-10-31 both 66000 10000 35000
```

*版と残高の出所.*　SAP S/4HANA Cloud Public Edition 2608 の Manage Cash Pools (Version 2) は子口座の目標、最小額、最大額、振替方向を取り扱う。最大額を超える手入力では警告が出る。本節で上限を一回の振替案に適用するのは、上記の契約による。実機では残高オプションにも留意する。たとえば Aggregated Actuals は口座残高プロファイルに従って One Exposure の実績フローを集計する。教材の計算元は各社の勘定1000である。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/186460fdc35a4b64a713da9bb00deb1e/f7a76f4160db4fe6914262fdd8787e10.html")[SAP · Manage Cash Pools (Version 2)] ／ #link("https://help.sap.com/doc/ce01d82756b947a1a043a5d5a3204226/2502.06/en-US/WN_CE2502.1_EN.pdf#page=66")[SAP · New Balance Option for Cash Concentration]

#pagebreak(weak: true)
== どの日の契約条件を使うか <pool-validity>

あるプールは工場の子口座 L001-JPY と親口座 H001-JPY からなる。十月契約 OCT-26 は両方向、十一月契約 NOV-26 は親から子への補填だけを認める。10月末に翌月の契約を登録しても、10月31日付の振替案に十一月の条件を用いる理由にはならない。

*定義.*　契約 $i$ の #term("validity-period") を始端と終端を含む日付の区間 $I_i=[a_i,b_i]$ とする。基準日 $t$ に適用できる契約の集合は $C(t)= {i ∣ a_i <= t <= b_i}$ である。本教材では同じ口座対について $C(t)$ の元は高々一つとする。十月契約の終端が10月31日ならば、次の契約の始端にできる最初の日は11月1日である。共通の端点を置くと、その日に二つの条件が競合する。

#matrix(
  ([参照], [有効期間], [方向], [目標・下限・上限（円）]),
  (
    ([OCT-26], [2026-10-01 ～ 2026-10-31], [双方向], [20,000・0・0]),
    (
      [NOV-26],
      [2026-11-01 ～ 2026-11-30],
      [親から子],
      [66,000・10,000・35,000],
    ),
  ),
)

*問.*　両社の帳簿が10月31日の振替実行後の残高を保ち、工場に20,000円、親に110,000円あるとする。10月31日と11月1日の各案を、適用した契約参照とともに示せ。

*解.*　10月31日の条件は OCT-26 であり、工場は既に目標に達している。11月1日は NOV-26 を用いる。親から子への35,000円が見込まれ、工場には11,000円の不足が残る。12月1日についてはどちらの期間にも属さない。条件を手で入れた仮の試算にはその旨を記す。

*実習.*　業務端末の `F3266A 2026-10-31` で表の二契約を登録せよ。新しい基準日を指定して `F3265 2026-11-01` を開き、適用した参照と変更番号を記録せよ。次に NOV-26 の上限を40,000円に改定する。変更履歴には登録時刻と新旧の上限が載る。有効開始日は新しい条件を適用する日、登録時刻は担当者が台帳を編集した時点である。この二つの日付は違ってよい。

*SAP での照会.*　SAP S/4HANA Cloud Public Edition 2608 の Manage Cash Pools (Version 2) は、親口座と子口座の割当てに有効期間を持つ。Change History では変更対象の項目、新旧の値、変更者、時刻を調べられる。教材は一組の口座を取り上げ、契約条件を参照と変更番号で識別する。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/186460fdc35a4b64a713da9bb00deb1e/f7a76f4160db4fe6914262fdd8787e10.html")[SAP · Manage Cash Pools (Version 2)]

#pagebreak(weak: true)
== 支払依頼番号が証明すること <pool-transfer-request>

親会社の財務担当が11月1日に工場への35,000円の振替を依頼した。受付番号は PR-000001、指図の参照は TOP-1101 である。工場の仕入担当が知りたいのは、今日の仕入代金にその預金を使えるかである。

*定義.*　#term("payment-request") は、支払口座、受取口座、金額および予定日を特定して支払を求める記録である。指図参照は依頼の根拠となった取引を指し、依頼番号はシステムが受け付けた記録を指す。銀行が採番する明細行の参照は、さらに別の番号になりうる。

*命題.*　依頼を受け付けたという事実だけから、受取口座の預金増加額は定まらない。

*証明.*　同じ指図 $r$ について、銀行での実行待ちの状態と、実行され受取口座に入金した状態を考える。いずれの状態でも $r$ の依頼番号は同じである。前者でこの取引による受取口座の増減は0円、後者では35,000円である。したがって依頼番号から預金増加額を一意に復元することはできない。□

*実習.*　業務端末で `F0691` を開き、支払会社 H001、振替予定日 2026-11-01、35,000円、指図参照 TOP-1101 を指定する。同じ指図を再入力し、番号が変わらないことを確かめよ。支払会社の端末で #term("payment-request-release") を行い、L001 の端末で同じ番号を照会せよ。処理履歴には登録日とリリース日が残る。いずれの操作でも両社の勘定1000の増減は0円である。

*問.*　工場から「仕入代金に35,000円を充ててよいか」と聞かれた。画面に Released とある。購買担当に何を回答できるか。

*解.*　親の資金担当が依頼を支払処理へ回せる状態にしたことは確認できる。受取口座に入金が記帳されたかは未確定である。工場口座の明細で指図参照 TOP-1101 の入金を調べ、親側の出金は親口座の明細で確かめる。

*SAP との対応.*　SAP S/4HANA Cloud Public Edition 2608 の J78 の手順では、F0691（Make Bank Transfers）で会社の銀行口座間の振替について支払依頼を作る。Release and Pay の選択により、作成・リリース・消込をまとめるか、段階を分けるかを選べる。一方、F3265・F3688 の資金集中から生成する依頼について、SAP は 2602 で自動リリースと Enable Payments による自動支払を区別している。本教材で F3265 の試算を F0691 に写す操作は、担当者が二法人間の手入力依頼に数値を写す練習である。記録には試算時の残高と、実際に依頼した金額をそれぞれ残す。#link("https://help.sap.com/docs/s4hana-cloud-best-practices/advanced-cash-operations-j78-gb/initiate-bank-transfer?locale=en-US&state=PRODUCTION&version=2608")[SAP · Initiate Bank Transfer] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/ee9ee0ca4c3942068ea584d2f929b5b1/0700f807d30942859ccd593a92bef362.html?version=2602.00")[SAP · Automatic Payments in Cash Concentration]

#pagebreak(weak: true)
== 同じ金額のどの入金か <pool-end-to-end>

親会社が工場へ送った二件の指図 TOP-1101、TOP-1102 はいずれも35,000円である。送金時に各指図参照を #term("end-to-end-identification") として伝えた。次の表で右端は取引を開始した側の識別子、その左は銀行が自分の記帳行に付けた #term("account-servicer-reference") である。

#matrix(
  ([取込日], [口座], [増減（円）], [銀行参照], [EndToEndId]),
  (
    ([2026-11-01], [H001], [−35,000], [HDB-01], [TOP-1101]),
    ([2026-11-01], [H001], [−35,000], [HDB-02], [TOP-1102]),
    ([2026-11-02], [L001], [+35,000], [LCR-02], [TOP-1102]),
    ([2026-11-02], [L001], [+35,000], [LCR-01], [TOP-1101]),
  ),
)

*問.*　金額と向きだけを観測すると、二つの出金と二つの入金の間に何通りの一対一対応が残るか。指図参照をも観測した場合はどうか。

*解.*　二通りある。一方の出金にどちらの入金を対応させるかを決めると、他方の対応は定まる。各指図の識別子が両口座で一回ずつ現れるという本問の条件の下では、指図参照の等しさを満たす対応は一通りである。11月1日の取込記録から TOP-1101 について報告できるのは HDB-01 のみである。翌日の記録まで読めば、工場での入金 LCR-01 を報告できる。

*集約のある場合.*　camt.053 の一つの記帳行には、複数の取引詳細が入ることがある。各取引の識別子が判明しても、記帳行の合計額をそのまま一件の指図に割り当てることはできない。識別子の記載がない場合や値が `NOTPROVIDED` の場合は、銀行の取引通知など別の根拠を求める。#link("https://www.iso20022.org/sites/default/files/documents/messages/mdr_part_2/ISO20022_MDRPart2_BankToCustomerCashManagement_2018_2019_v1_0.pdf")[ISO 20022 · Bank-to-Customer Cash Management]

*実習.*　「銀行振替 ─ 同額二件の着金照会」で両社のファイルを受領日順に取り込め。通常業務では F0691 で TOP-1101 の依頼を登録し、各社の FF_5 で11月の教材例を選ぶ。依頼の照会画面で取込基準日を11月1日から11月2日に進め、どの証憑が加わるかを記録せよ。照会は銀行明細と支払指図を突き合わせる操作である。預金仕訳と銀行明細の消込は別途行う。


*SAP との対応.*　SAP S/4HANA 2025 FPS02 の電子銀行明細では、interpretation algorithm が明細の情報から消込対象となる未消込明細を探す。たとえばアルゴリズム029が探すのは payment order number である。教材の依頼照会は、取込済みの取引参照と指図参照の等しさをまず調べ、候補の記帳額と向きを示す。実機で同じ消込結果を予測するには、適用したアルゴリズムと、そこへ渡された参照の種類を調べる必要がある。#link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/3cb1182b4a184bdd93f8d62e3f1f0741/4dc5efb40c381c36e10000000a42189b.html")[SAP · Interpretation Algorithms]

#pagebreak(weak: true)
== 会社間利息をどの元本で計算するか <pool-interest>

*定義.*　#term("accrued-interest") は、契約に従って日数の経過に対応する利息を認識した額である。貸手が回収していない額は未収利息、借手が支払っていない額は未払利息となる。元本の返済は貸借元本を減らし、計上済み利息の決済は未収・未払利息を減らす。

一通の利息通知が対象とする期間を半開区間 $[a,b)$ とする。日にち $t$ の終了時の元本を $P_t$ 円、その日に適用する単利の年率を $r_t$ #term("basis-point") とする。1 bp は百分率で0.01ポイント、割合では $1/10 000$ である。契約が #term("act-365-fixed") を採用し、金利と元本がともに非負なら、通知額 $I$ は次式で定まる。端数はこの契約の約定により合計後に1円単位で四捨五入する。

$
  N = sum_(a <= t < b) P_t r_t, quad D = 365 times 10 000, quad I = floor((N+D/2)/D).
$

*命題.*　元本と金利が同じ区間を二つに分けても、丸める前の分子は変わらない。実際、$P r (d_1+d_2)=P r d_1+P r d_2$ である。一方、各日の端数を先に丸めると、通知の円額が変わり得る。1日当たり0.4円が2日続けば、日ごとの丸めの和は0円、通知単位では1円である。$abs(D I-N) <= D/2$ は Lean の `PoolInterest.rounding_bound` に対応する。

*例.*　工場 L001 は8月1日に100,000円を親会社 H001 に貸し付け、3日に40,000円を回収した。年率3.65%は4日から7.30%に変わる。利息計算日は8月31日で、9月1日は計算に含めない。両社で返済日の終了時元本を用いる。

#table(
  columns: (1.7fr, auto, auto, auto, auto),
  table.header(
    [*開始日 ～ 終了日未満*],
    [*日数*],
    [*元本（円）*],
    [*年率（bp）*],
    [*利息（円）*],
  ),
  [2026-08-01 ～ 2026-08-03], [2], [100,000], [365], [20],
  [2026-08-03 ～ 2026-08-04], [1], [60,000], [365], [6],
  [2026-08-04 ～ 2026-09-01], [28], [60,000], [730], [336],
)
通知 INT-0831 の利息は $20+6+336=362$ 円である。工場は未収利息に362円を借記し、受取利息に362円を貸記する。親会社は支払利息に362円を借記し、未払利息に362円を貸記する。両社の当月損益への寄与は符号が逆となる。8月末の預金にはどちらの仕訳も影響しない。教材では、利息計上後に同じ計算期間の元本や適用利率を変更することはできない。計上に先立ち、期間内の元本返済を銀行明細と照合する。

親会社は9月1日に362円を送金し、工場の口座に2日に着金した。9月1日の終了時点では工場の未収利息が362円、親の未払利息が0円である。差の調査には親の出金明細と工場の入金明細を使う。着金後は両社とも未決済利息が0円となり、貸付・借入元本は各60,000円残る。

*実機との対応.*　SAP S/4HANA Cloud Public Edition の In-House Banking では、*Manage In-House Bank Conditions*（F5941）で、銀行エリア、グループ、個別口座に利息条件を設定できる。2608 の標準業務例には、固定利率の単利と参照利率による計算がある。外部銀行との契約を管理する *Manage Bank Account Interest Conditions*（F9017）は別のアプリである。教材の `ZPOOL_INT` は会社間貸借ごとに契約上の年率を記録する演習画面である。円建て、非負の固定年率、元本の価値日と記帳日が一致する契約を扱う。
#link("https://help.sap.com/docs/s4hana-cloud-best-practices/in-house-banking-6bp-cl/manage-in-house-bank-conditions?locale=en-US&state=PRODUCTION&version=2608")[〔SAP・社内銀行の利息条件〕]　#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/186460fdc35a4b64a713da9bb00deb1e/d4884a84e4534ebd9f78284fe0f7e1cb.html")[〔SAP・外部銀行の口座利息〕]

#pagebreak(weak: true)
== 支払依頼の消込と銀行引落

*例.*　親会社 H001 は工場 L001 に35,000円を貸し付ける。10月30日に依頼をリリースし、11月1日に支払担当者が実行した。指図参照を TOP-1101 とする。支払時に用いる #term("outgoing-bank-clearing-account") を $C$、会社間貸付金を $L$、支払会社の預金を $B$ と書く。借方を正、貸方を負とする。

#table(
  columns: (auto, 1fr, 1fr),
  [根拠], [借方], [貸方],
  [支払実行の消込伝票 PAY-1],
  [会社間貸付金 1160　35,000],
  [出金仮勘定 2185　35,000],

  [親会社の銀行通知 HDB-01], [出金仮勘定 2185　35,000], [預金 1000　35,000],
)

両仕訳の和は $35 000(e_L-e_C)+35 000(e_C-e_B)=35 000(e_L-e_B)$ である。合計すれば仮勘定の成分は消える。途中で帳簿を閉じれば $C$ に貸方残高が残り、支払処理を済ませた金額のうち引落の記帳を待っている額を読める。いずれの仕訳も親会社の帳簿に属する。工場の預金を調べるときは工場の通知を開く。

*証拠の選択.*　HDB-01 と HDB-02 がともに35,000円の引落なら、金額はどちらの明細も選び出す。各明細に一つずつある #term("end-to-end-identification") を調べる。TOP-1101 に一致するのは HDB-01 である。教材では支払口座・入出金の向き・金額・参照・日付が一致する個別の出金から引落伝票を作る。F1520 ではその伝票と元の明細を結びつける。結びつけた際に追加で減る預金は0円である。

*SAP S/4HANA との対応.*　SAP S/4HANA Cloud Public Edition の J78（2608、中国向け業務例）は、銀行振替を Pay すると依頼の消込伝票番号を表示する。依頼が Released にとどまった場合などには F111 で当該実行IDのログを調べる。教材の F111 では依頼一件を支払う。新規貸付と元本返済のいずれかを選び、支払額を出金仮勘定へ記帳する。勘定番号 2185 は教材の勘定体系である。

#link("https://help.sap.com/docs/s4hana-cloud-best-practices/advanced-cash-operations-j78-cn/pay-payment-request?locale=en-US&state=PRODUCTION&version=2608")[SAP・Pay Payment Request]　#link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/ac319d8fa4ea4624b40a58d23e3c4627/87d0fa56cf3a495ce10000000a4450e5.html")[SAP・銀行仮勘定と銀行確認]
