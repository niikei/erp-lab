= FI の照会と訂正

本章の票は、依頼を受け取った時点の言葉から引く。金額の誤り、選択条件の誤り、閲覧範囲の違いは、いずれも画面上で「見えない」と報告される。比較する二つの画面で company code、ledger、通貨、対象日、伝票番号をそろえ、初めて金額の比較ができる。

対象は *SAP S/4HANA Cloud Public Edition 2608.3*（2026-11-30調査）。各票のアプリ・設定・処理条件は SAP の公式資料による。数値は教材のための例である。各票の是正は原因が確認できた後の処理を示す。実際に転記する担当者と許される期間は各社の業務分掌・締め手順に従う。
#let cite-field(title, url) = link(url, text(size: 0.88em)[〔#title〕])
#let symptom-index(key) = link(label("symptom-" + key))[症状索引へ]

== 「支払った請求に督促が来た」 <case-paid-invoice-dunned>

*受け取る証跡*　customer の remittance advice（送金案内）の invoice reference と振込額・日付、銀行明細の該当行、dunning proposal（督促案）の作成日、対象の請求番号。会社コードと会計年度を添える。取引先が同じで請求額も同じという一致だけでは、二枚のうちどちらが支払済みかは決まらない。

*照会順*　① F0711（Manage Customer Line Items）を当該 customer・company code に絞り、対象日現在の open items と、入金・消込済みを含む全明細を見比べる。② 入金伝票があれば clearing entry をたどり、そこに含まれる請求番号の集合を送金案内と突き合わせる。③ 督促案の後に入金された場合、督促を作成した時点の明細と現在の明細を別に読む。入金自体が見つからない場合は、銀行明細の処理状況と on-account payment（対象請求未指定の入金）を調べる。
#cite-field(
  [customer 明細から消込先へ],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/a84c719bc5a74b3fa3ecbe1cc47157da.html",
)
#cite-field(
  [銀行明細の処理状況],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/e042e6cb0bae4718ba0e025825f73e88.html",
)

*是正と検算*　正しい customer の実在する入金を別の請求に充当した場合、F2223（Reset Cleared Items）の詳細で影響する明細を全件確認する。取消によりその clearing で消えた明細が再び開く。該当する入金と請求を再消込し、bank の転記額、customer の残高、残った請求番号の三つを照合する。入金自体の誤記なら reversal も検討対象となり、clearing entry に exchange rate difference が含まれる場合はその reversal が必須である。すでに送付した通知の扱いは AR 担当者に引き継ぐ。
#cite-field(
  [reset と reset and reverse の分岐],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/a21af993466648b994144cdd15ab1a39.html",
)
*例（同額の請求二件）.*　7月30日に AO 宛の請求 $A, B$ を各10,000円転記し、翌日に10,000円の入金 $P$ を受けた。送金通知が指定する請求は $B$ である。$O(t)$ を日 $t$ の終了時点で未消込の明細の集合とする。8月1日に $A$ と $P$ を誤って消し込み、3日にその消込を取り消し、4日に $B$ と $P$ を消し込むと、次の表を得る。

#table(
  columns: (auto, 1fr, auto),
  table.header([*基準日*], [*$O(t)$*], [*借方額と貸方額の差*]),
  [2026-07-31], [$\{A,B,P\}$], [10,000 円],
  [2026-08-01], [$\{B\}$], [10,000 円],
  [2026-08-03], [$\{A,B,P\}$], [10,000 円],
  [2026-08-04], [$\{A\}$], [10,000 円],
)

各日とも残高は同じである。ゆえに、残高と入金額のみから消込の相手を決めることはできない。教材では `FBL5N AO CLEARED 2026-08-01` で入金 BANK の消込伝票 CLR-801 を開き、参照元の請求 AR-A（参照 S-71）を通知上の S-72 と比較する。`FBL1N` で同じ番号の仕入先を照会したときの母集団は別である。

SAP S/4HANA Cloud Public Edition 2608 の *Manage Customer Line Items*（F0711）は顧客別の明細や期末の未充当入金を、*Manage Supplier Line Items*（F0712）は仕入先別の明細や基準日時点で支払期日を過ぎた未決済請求を検索できる。教材の OPEN、CLEARED、ALL は一つの基準日で再構成した通常明細の表示条件である。CLEARED はその日までに成立し、同日までに取り消されていない消込を表示する。過去の状態を再構成する手順は本教材の取引履歴に基づく。実機での消込取消前の状態の立証には、利用できる変更履歴や保存済みの月末明細も確かめる。
#cite-field(
  [F0711 の照会範囲],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/37e57e54279c2457e10000000a44176d.html",
)
#cite-field(
  [F0712 の照会範囲],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/fd8427fa19d140c7b66d8457a70473a1/86248754a0cd9d62e10000000a445394.html",
)

#symptom-index("paid-invoice-dunned")

== 「GR/IR に残高がある。何を消せばよいか」 <case-grir-balance>

*受け取る証跡*　purchase order（購買発注）の番号と明細番号、material document（品目伝票）、supplier invoice、各転記日、数量・単位・通貨を控える。例えば同じ supplier の車輪二件にそれぞれ −6,000円と ＋6,000円が残ると、勘定全体は零になる。各明細が照合済みであることは導けない。

*照会順*　① F3303（Monitor GR/IR Account Reconciliation）で会社・仕入先を絞り、F3302（Reconcile GR/IR Accounts）の未解決明細に進む。現在は照合済みの発注が一覧から消えていても、前月末の残高はありうる。② 過去の期末については F2217（Display Line Items in General Ledger）で対象勘定の基準日現在の open items を取り出す。購買伝票履歴ではその日までの入庫・請求を転記日で選び、取消を控除して同一単位で数量を比べる。③ 数量が合えば金額、価格条件、返品・取消、どの発注明細を参照したかを調べる。翌月初に届いた請求は、前月末未着だったことの証跡になりうる。アプリが見えないときは当該 business catalog と導入範囲を管理担当に照会する。
#cite-field(
  [GR/IR モニタ],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/8700d78b2faf49f6aff17857bd674f27.html",
)
#cite-field(
  [F3302 に表示される発注],
  "https://userapps.support.sap.com/sap/support/knowledge/en/3593876",
)
#cite-field(
  [基準日の G/L 明細],
  "https://help.sap.com/docs/r/0fa84c9d9c634132b7c4abb9ffdd8f06/latest/en-US/bd874158706b9144e10000000a4450e5.html",
)
#cite-field(
  [照合・処理ステータス],
  "https://learning.sap.com/courses/invoice-verification-in-sap-s-4hana/using-fiori-apps-for-gr-ir-reconciliation",
)
#cite-field(
  [関連 catalog、KBA 公開概要],
  "https://userapps.support.sap.com/sap/support/knowledge/en/3134864",
)

*是正と検算*　実際に入庫済みで請求未着なら、未着数量と担当者を記録し、正当な残高として追跡する。別明細への誤入力なら、購買・倉庫・AP のうち元伝票を管理する担当者がその記録を訂正する。差異処理を要する場合は根拠を PO item に結び付ける。再照会では「入庫10個、請求6個、未照合4個」のように、明細別の数量と金額の両方が説明できることを確かめる。
#cite-field(
  [処理履歴と root cause],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/c0c54048d35849128be8e872df5bea6d/2f6ca5c000384017a2c985ab290aae97.html",
)
#pagebreak(weak: true)

=== 追加請求が来ないときの勘定整備

*定義.*　標準価格の在庫品を一定の発注単価 $p$ で購入する。ある入庫について、基準日までの入庫数量を $g$、請求済数量を $i$、勘定整備により処理した正味数量を $m$ とする。取消済みの整備を $m$ から除く。未処理数量は $u = g - i - m$ である。教材では入庫先行・円建てとし、GR/IR 勘定の当該入庫に帰属する貸方残高は $p u$ 円となる。

*例.*　仕入先 RIM から車輪を1本3,200円で買い入れた。発注 PO-104 の入庫は5本と3本、各入庫に対する請求は3本と1本である。同じ仕入先への PO-140 には未請求の4本がある。いずれの発注にも12,800円が残る。8月28日、PO-104 に限り追加請求をしない旨の回答を受けた。回答を記録した時点で仕訳は生じない。8月31日に `MR11` で PO-104 の4本を整備すると、借方 GR/IR 勘定、貸方 purchase price variance に各12,800円を計上する。在庫数量12本と既計上の買掛金12,800円は保たれる。PO-140 の残高は回答の範囲外にある。

*命題.*　数量 $x$ の整備とその全額取消を順に行い、間に他の異動がなければ、取消後の未処理額は整備直前の額に等しい。実際、整備直後の額に取消額を加えると $p (u - x) + p x = p u$ を得る。取消の転記日が翌月であれば、整備日の月末残高は当日のまま残る。

9月1日に回答が訂正された。`MR11SHOW` で整備伝票 MAINT-104 を照会し、9月1日付で取り消す。翌日、最初の入庫に対する1本分の請求を転記する。次表の中央二列は発注別の GR/IR 貸方残高、右列は両方の発注を合わせた仕入先 RIM の買掛金残高である。単位は円とする。

#table(
  columns: (1fr, 1fr, 1fr, 1fr),
  align: (left, right, right, right),
  table.header([*基準日*], [*PO-104*], [*PO-140*], [*買掛金*]),
  [2026-08-28], [12,800], [12,800], [12,800],
  [2026-08-31], [0], [12,800], [12,800],
  [2026-09-01], [12,800], [12,800], [12,800],
  [2026-09-02], [9,600], [12,800], [16,000],
)

9月2日、GR/IR の貸方残高は合計22,400円である。この金額は発注単価と未処理数量から得られる。一方、買掛金16,000円の裏付けは3枚の請求書であり、そのうち3,200円が当日に増加した。

SAP S/4HANA Cloud Public Edition 2608 の直接材購買手順には MR11 による整備と MR11SHOW による取消がある。SAP S/4HANA の勘定決定では、標準価格の品目には価格差異勘定を用いる。移動平均価格品の相手勘定は在庫充足状況に依存し、勘定設定付き発注では原価・資産等の発注明細の勘定設定に従う。教材の確認伝票 ACK-104 は、仕入先回答の対象を記録するための演習上の伝票である。
#cite-field(
  [直接材購買の処理一覧],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/procurement-of-direct-materials-j45-ro/overview-table?version=2608",
)
#cite-field(
  [価格管理と整備時の相手勘定],
  "https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/af9ef57f504840d2b81be8667206d485/72256b54f94c8f4ce10000000a4450e5.html",
)
#cite-field(
  [取消日を指定した整備伝票の取消],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/service-and-material-procurement-project-based-services-j13-de/cancel-accounting-document-optional?locale=en-US&state=PRODUCTION&version=2608",
)

#symptom-index("grir-balance")

== 「前月分を転記できない」「先月分が今月に出た」 <case-posting-period>

*受け取る証跡*　document date（証憑の日付）、posting date（転記日）、伝票の有無、対象の company code、account type と勘定番号、ledger、処理元が FI・MM・SD のいずれか、表示されたメッセージを控える。伝票が存在すれば番号と fiscal year から始める。存在しなければ入力画面とエラーから始める。

*照会順*　① 会計年度の区切りを fiscal year variant で確かめ、posting date がどの通常期間に当たるか求める。会計年度最終月の日付を持つ伝票では、実際に指定された special period（特別期間）も調べる。例えば期12が閉じ期13が開いていると、手入力の G/L 伝票と billing の取消とで選ばれる期が異なりうる。② FI の転記拒否なら F2293（Manage Posting Periods）で当該 company code に適用される posting period variant・account type・勘定範囲を調べる。通常期間と adjustment period とでは適用条件が異なる。調整期間だけが開いているときは、操作者が対象 authorization group に属するかを管理担当に確認する。③ 締めと処理が前後した疑いがあれば Display Change Log で当日前後の変更前値・変更後値を比べる。
#cite-field(
  [期間の開閉と対象],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/a11940e4f97143d98a82e4741827e580.html",
)
#cite-field(
  [期12と期13が分かれる実例],
  "https://userapps.support.sap.com/sap/support/knowledge/en/3146015",
)
#cite-field(
  [調整期間の権限例],
  "https://help.sap.com/docs/sap_s4hana_cloud/0fa84c9d9c634132b7c4abb9ffdd8f06/41da8ed581bb481ea07a791c5ff3c350.html",
)
#cite-field(
  [期間設定の変更履歴],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/f2cb4b39a1b947808aebda5dcdd05ceb.html",
)

*是正と検算*　未転記なら、経理の締め担当が決めた日付・期間で登録する。既転記なら、元の業務で取消可能か、関連明細がすでに cleared かを確認する。FI 起源で reversal を行う場合、元の期間が閉じていれば開いている期間の posting date を用いる。MM 起源で数量も変わるなら MM の取消経路を使う。元伝票・訂正伝票・正しい再転記を並べ、両方の期間の勘定明細と試算表を再集計する。誤りが転記前に止まった場合には reversal は生じない。
#cite-field(
  [FI の reversal と他業務からの取消],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/a580d1538cdf4608e10000000a174cb4.html",
)
#symptom-index("posting-period")

== 「満期の invoice が自動支払に出てこない」 <case-payment-excluded>

*受け取る証跡*　supplier、invoice 番号、due date、登録日、金額、F0770 の run date・identification・対象 company code・Docs Entered Up To、payment block の有無、提案と本実行のどの段階かを控える。

*照会順*　① F0712（Manage Supplier Line Items）で対象 invoice が未決済か確認する。② F0770 の選択条件を照合する。2026-05-01付の請求を2026-05-07に登録した場合、Docs Entered Up To が2026-05-06なら選外となる。③ *Display Automatic Payments Logs*（F6782）で run を特定し、due date check と payment method determination のメッセージを区別する。前者は期日、後者は支払方法と house bank の組合せ、必要な銀行情報を担当者と照合する。④ invoice 自体の保留なら F1060A（Supplier Invoices List）から明細の差異理由を調べる。
#cite-field(
  [実登録日・支払方法の FAQ],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/031c345485b84c8c94265be9ef61d3a8/0bf4918dd83a4e92bc87fc575166e93f.html",
)
#cite-field(
  [支払ログ],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/031c345485b84c8c94265be9ef61d3a8/34f4a0f46d684ed78fb36043a5a93a6b.html",
)

*是正と検算*　抽出範囲の誤りなら選定条件を直して proposal を再点検する。blocked invoice なら購買担当・仕入先と差異を確かめ、release authorization のある担当者が支払可否を決める。過去の run が支払済み、または payment medium を作成済みなら、その結果を先に照会する。同じ invoice の支払伝票・支払媒体・銀行引落明細を順に対応させ、一度だけ支払われたことを確かめる。
#cite-field(
  [保留解除の権限と参照先],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/ea000f40b88b4ff6b75e630aa2cf0e39.html",
)
#cite-field(
  [支払媒体と実行状態],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/186460fdc35a4b64a713da9bb00deb1e/45698054f87c033de10000000a441470.html",
)
#symptom-index("payment-excluded")

== 「外貨評価の金額が期待と違う」 <case-fx-difference>

*受け取る証跡*　原通貨額、company code currency での当初額、posting date、clearing date、valuation key date、対象 ledger、valuation rule、レートの単位、job template、run ID、test/update の別を控える。以下では Advanced Foreign Currency Valuation を扱う。

*照会順*　① invoice が基準日に未決済だったか、どの通貨建てのどの account を対象としていたかを確認する。② F1927（Schedule General Ledger Jobs）の log と results を開き、当初・基準日の rate と Revaluated Value を読む。Diff. Prev. Period は前回評価額と当初額の差である。今回の差額は Delta Difference、同一期間の既転記額を控除した結果は Posted Difference で照合する。③ 何も選ばれていない場合は、対象 ledger と company code、valuation rule、financial statement version の semantic tag FX への割当を調べる。④ 計算行があるのに journal entry がない場合は Update Run、メッセージ、既転記の差額を照合する。
#cite-field(
  [対象設定と productive run],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/accounting-and-financial-close-j58-pe/perform-advanced-foreign-currency-valuation?version=2608",
)
#cite-field(
  [結果欄の定義],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/9398b21467144284b7315109ea7b8175.html",
)

*是正と検算*　例として100 USD の receivable を150 JPY/USD で初回認識し、前回基準日148、今回149とする。未決済・毎期末時価・差額繰越という条件では、今回の評価額は14,900円、当初比 −100円、前回比 ＋100円である。新しい差額だけを見ると符号が逆に見える。設定・rate の修正を要するなら担当者が test run を比較し、修正後の残高と累積差額を確認してから本転記を扱う。結果にある journal entry の参照と金額を控え、手動調整との二重計上の有無を調べる。
#cite-field(
  [結果の事後分析],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/372bd396f8684a0aa642dd40ea5d67bd.html",
)
#symptom-index("fx-difference")

== 「償却予定はあるのに G/L の費用が零」 <case-asset-depreciation>

*受け取る証跡*　company code、asset number と subnumber、ledger、depreciation area、取得時の journal entry、asset value date、対象 fiscal year と period、posting run の job ID を控える。planned depreciation（計画償却額）と posted depreciation（転記済償却額）のどちらを見たかを区別する。

*照会順*　① F3425A（Manage Fixed Assets）で取得価額が該当評価に存在するか調べる。② depreciation key を使う環境では asset value date と period control から償却開始期を確認する。同じ設備でも valuation が異なれば金額は異なりうる。③ F1914（Schedule Asset Accounting Jobs）で対象 company code・period・ledger の Depreciation Posting Run の状態、Test Run、Log and Results を確認する。④ 財務側では F0717A の Ledger View で同じ ledger を選ぶ。leading area と statistical area の双方に転記した伝票なら、後者の明細は Subledger-Only Items タブに現れる。statistical area だけの伝票（例、area 15 のみ、番号が G で始まるもの）は F0717A には表示されない。資産の reporting app で確認する。
#cite-field(
  [資産価額日と period control],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/9736dd51e2193946e10000000a44538d.html",
)
#cite-field(
  [償却ジョブの選択とログ],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/asset-accounting-j62-pe/manage-depreciation-run?version=2608",
)
#cite-field(
  [資産明細の表示範囲],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/a47966c44c9349d99b43f0f9377266fb.html",
)

*是正と検算*　開始期未到来なら予定と正しい時期を示す。test run のみなら Asset Accountant が既存の本転記、締め日程、ログを確認する。エラーがある場合は、原因の master data または設定を担当に引き継ぎ、同じ選択条件で再評価する。取得後に他の取引がない設備のとき、net book value は取得価額から accumulated depreciation を控除した額である。対象 ledger の depreciation expense の月額と累計増分を照合する。
#cite-field(
  [評価別の資産価額],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/aec7ecb2ee11437bbbc2041572be9612.html",
)
#symptom-index("asset-depreciation")

== 「伝票は読めるが、担当者と同じ操作ができない」 <case-missing-app>

*受け取る証跡*　app ID、edition と release、対象 company code と伝票種別、現れない action 名を控える。「tile が見えない」「一覧に対象明細が出ない」「表示できるが Reverse が選べない」のいずれかを記す。同じ権限を持つはずという申告だけでは、原因を判定できない。

*照会順*　① display できる元伝票の種別と状態を確かめる。すでに cleared か、MM 起源かによって正しい訂正経路が違う。② それでも説明がつかなければ、管理担当が *IAM Information System* で business role、catalog、IAM app、restriction、launchpad space/page の関係を調べる。③ F0717A では、例えば `F0717A_03_TRAN` のみなら display、これと `F0717A_85_TRAN` の組合せなら display と reverse となる。既存資産担当者が更新後に新しい F3425A を使う際も、該当 IAM app の割当を確認する。
#cite-field(
  [IAM Information System],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/53e36b5493804bcdb3f6f14de8b487dd/82d17cfdb0f3464b9735e4ded705f71f.html",
)
#cite-field(
  [journal entry の機能別権限],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/0e177f8e71684d73b0abaede8910a809.html",
)
#cite-field(
  [F3425A への移行],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/f50e9b1601914299bc048ff6f3377b0b.html",
)

*是正と検算*　業務分掌に沿った制限なら、対象の journal entry と必要な action を権限のある担当者に渡す。割当誤りの場合は権限管理者が対象 role・組織・操作に限定して整合させる。検証用の伝票と利用者で、想定した表示範囲・操作が利用できることを確認する。対象外 company code の明細まで表示できるなら調査を終えない。
#cite-field(
  [権限モデル],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/53e36b5493804bcdb3f6f14de8b487dd/b9fd81647cdf45f5ad462a50222c2caa.html",
)
#symptom-index("missing-app")

== 実機で一票を調べるには

*解説とシミュレーション*　SAP Learning の *Implementing Financial Accounting in SAP S/4HANA Cloud* で対象製品 Public Edition を確かめ、general ledger、AR、AP、fixed assets、closing の単元を選ぶ。原理と画面の予習には公開教材を、実記帳の証跡には指定された演習システムの伝票を用いる。
#cite-field(
  [Financial Accounting の学習経路],
  "https://learning.sap.com/learning-journeys/implementing-financial-accounting-in-sap-s4hana-cloud",
)

*Basic trial*　日本の SAP 公式ページでは、登録から30日間の共有テナントで、あらかじめ用意された finance・製造等のシナリオを試せる。自社マスタの構築や独自の設定を必要とする票には向かない。延長時は新しい trial account が割り当てられ、元データを引き継げないため、途中で調べた教材上の伝票番号は環境名・利用期間と組にして記録する。
#cite-field(
  [日本のトライアルと利用範囲],
  "https://www.sap.com/japan/products/erp/s4hana/trial.html",
)

*Practice system*　有効な SAP Learning Hub subscription があれば、Hands-on Practice の一覧で該当講座のシステムを選び Enroll する。My Learning の講座タイルで setup guide、演習、利用可能期間を確認する。共有環境で指定されるグループ番号を設問のプレースホルダに代入する。課題によってロールと登録済みシナリオが異なるので、各票の手順を再現できるかは講座側の前提で確かめる。
#cite-field(
  [Practice system の登録・期間・グループ番号],
  "https://learning.sap.com/helpcenter/learninghub-subscription/practice-systems",
)

*自社の検証環境*　練習用の company code、サンプルの customer・supplier、利用できる business role と許可操作を環境管理者に確認する。最初の課題には、同額の請求二枚への一件の入金を選ぶとよい。手順書には「期待する open item の番号」を先に記入する。実行後、銀行の差引額・customer 残高・未消込の請求番号を埋め、SAP の app ID と Rust 側の `trace` を併記する。表示だけの role でも、事前に用意された伝票があれば照合部分を行える。
