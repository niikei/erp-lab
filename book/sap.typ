= SAP S/4HANA の伝票を読む

// This chapter can be included without importing macros from the rest of the book.
#let source(title, url) = link(url, text(size: 0.88em)[〔#title〕])

倉庫係が車輪の *goods receipt*（入庫）を登録した。経理係はその日の *accounts payable*（買掛金、AP）を調べたが、その納品に対する仕入先の請求明細はまだ載っていない。材料の在庫は増えている。この二つの観察は両立する。本章では、物の動き、同じ取引から生じる journal entry（会計伝票）、および期末の照会条件を順に調べる。

比較対象は *SAP S/4HANA Cloud Public Edition 2608.3 (HFC6)* である。2026-11-30を調査基準日とした。SAP は同版の顧客向けリリース資料を2026-11-05に公表した。以下は英語版の製品ヘルプ、SAP Learning、国・地域別 Best Practices 手順に基づく資料上の照合である。本書の実行記録は Rust 版に限る。各テナントの有効な業務範囲・権限・設定に従って、表示されるアプリと実際の転記先は変わる。
#source(
  [2608.3 の変更履歴],
  "https://help.sap.com/doc/ce01d82756b947a1a043a5d5a3204226/2608.06/en-US/WN_CE2608.3_EN.pdf",
)

SAP University Competence Center Magdeburg の *Global Bike* では、同じ架空の自転車会社を用いて購買・生産・販売・会計を学ぶ。本書の会社、部品表、伝票、金額は独自に設けた。大学教材の製品環境と本章の Public Edition はそれぞれ別個の比較対象である。
#source(
  [大学教材の構成],
  "https://portal.ucc.cloud/welcome/enterprise-management-with-sap-s-4hana/",
)

== 金額をどの伝票に帰属させるか

Journal entry を照会するときは、*company code*（会社コード）、*fiscal year*（会計年度）、会計伝票番号を控える。元の業務伝票と journal entry にはそれぞれ番号がある。*Display Journal Entries*（F7697）では会計明細から関連伝票や伝票フローを参照できる。購買発注番号から始めた調査と、general ledger（総勘定元帳）の金額から始めた調査を、ここで突き合わせられる。ただし F7697 に表示されるのは会計伝票ヘッダ（BKPF）を持つ伝票である。この一覧だけから Universal Journal の全明細を数えることはできない。
#source(
  [識別項目と元伝票参照],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/c0c54048d35849128be8e872df5bea6d/ad386fbe3d8042a784b0e8b0f6a0e248.html",
)
#source(
  [伝票照会],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/4e69fcc869d94c348b4577291c7c1a09.html",
)

*Journal entry type*（伝票タイプ）はヘッダに属する。使用できる勘定種別と伝票番号範囲を規定する。対して *posting key*（転記キー）は各明細の勘定種別・借貸の側に関わる。G/L account（総勘定元帳の勘定）の場合、40 が debit（借方）、50 が credit（貸方）である。アプリが入力された debit・credit の金額から posting key を決める場合、画面に 40 や 50 を手で入力する必要はない。document date（証憑の日付）、posting date（転記日）、勘定、金額などを検査し、貸借差額が零であれば転記の金額条件を満たす。
*伝票ヘッダを入力する.*　銀行通知 BK-731 が 2026-07-31 の引落を示す。Company Code は L001、Document Type は SA、Currency は JPY とする。Document Date には証憑に記された日を、Posting Date には記帳する日を入力する。本例では両方が 2026-07-31 である。Reference に BK-731 を写せば、転記後に銀行通知から仕訳へ戻れる。SAP で Reference や Document Header Text の入力が必須かは伝票タイプなどの設定による。本演習では銀行通知との照合に Reference を用いる。Posting Key・G/L Account・Amount は明細ごとに入力する。預金から引き落とされた600円の手数料なら、借方は 40・5100・600、貸方は 50・1000・600 となる。#link("https://help.sap.com/docs/SAP_ERP/34e83d3c59844048bb8289f00ce23ddd/fe4ad953189a424de10000000a174cb4.html")[SAP Help · Entering Document Headers]

#source(
  [伝票タイプ],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/2394c05557191d22e10000000a44147b.html",
)
#source(
  [転記キー],
  "https://learning.sap.com/courses/explaining-general-concepts-of-postings/explaining-the-usage-of-document-types-document-numbering-and-posting-keys_ed03c058-01fa-4b33-b5c3-b79348d3cbdd",
)
#source(
  [入力検査],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/1d50d7531a4d424de10000000a174cb4.html",
)

*Universal journal*（ユニバーサルジャーナル）では financial accounting（財務会計）と management accounting（管理会計）が共通の明細を用いる。SAP はこの明細を格納する表を ACDOCA として説明している。ある費用を company code 別に合計するか、cost center（原価センタ）別に分析するかは集計軸の違いであり、利用者が閲覧できる範囲には権限が働く。受注数量や入金の対応先を知るには、それぞれの業務伝票・明細参照も必要である。
#source(
  [共通の明細と分析権限],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/c0c54048d35849128be8e872df5bea6d/76c59195039142338af63e8a1a7c016f.html",
)

== 車輪を受け取る日と、仕入請求書を受け取る日

+ 購買担当者は *Manage Purchase Orders*（F0842A）で品目、数量、単価、仕入先を定める。在庫品に通常の purchase order（購買発注）を発行した段階では FI の journal entry は生じない。発注明細には goods-receipt-based invoice verification（入庫基準の請求書照合）の設定もある。#source([直接材の発注手順], "https://help.sap.com/docs/s4hana-cloud-best-practices/procurement-of-direct-materials-j45-pt/create-purchase-order") #source([購買から支払までの会計], "https://learning.sap.com/courses/explaining-payables-invoice-processing/exploring-the-procure-to-pay-process_d7a4061e-3d6a-44ff-bab5-e548bc258dfc")
+ 倉庫担当者は *Post Goods Receipt for Purchasing Document*（F0843）で purchase order の明細、実際の入庫数量、単位、document date、posting date を確認する。通常の発注入庫の movement type（移動タイプ）は 101 である。評価対象の在庫品では material document（品目伝票）と journal entry を得る。#source([入庫アプリ], "https://help.sap.com/docs/SAP_S4HANA_CLOUD/32da8359c8ee4e8b8e8c5e15cacba5aa/9ddf815494758c4ce10000000a4450e5.html") #source([入庫の入力項目], "https://help.sap.com/docs/SAP_S4HANA_CLOUD/32da8359c8ee4e8b8e8c5e15cacba5aa/31661de4ee984e4ea7a3a984e6bcca4b.html") #source([移動タイプ], "https://help.sap.com/docs/SAP_S4HANA_CLOUD/32da8359c8ee4e8b8e8c5e15cacba5aa/840b924d5a60497c8eba690bab1c5bdc.html")
+ AP 担当者は *Manage Supplier Invoices*（F0859）のタイル *Create Supplier Invoice* を開き、purchase order 等を参照し、数量と請求額を確かめたうえで転記する。GR/IR clearing account（入庫・請求書受領仮勘定）は、入庫と請求の間に生じる差を受ける。*Monitor GR/IR Account Reconciliation*（F3303）で数量差・金額差の概況を確認し、*Reconcile GR/IR Accounts*（F3302）で発注明細を調べる。仕入先別の未払額は *Manage Supplier Line Items*（F0712）で確かめる。#source([請求書の入力], "https://help.sap.com/docs/s4hana-cloud-best-practices/produce-and-sell-standard-products-inventory-management-54u-sg/create-supplier-invoice-with-po-gr-relation") #source([GR/IR の照合], "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/8700d78b2faf49f6aff17857bd674f27.html") #source([仕入先明細], "https://help.sap.com/docs/s4hana-cloud-best-practices/accounts-payable-j60-jp/view-supplier-line-items?version=2608")

*例（standard price と発注価格）*　車輪を一個だけ入庫したとする。以下は税・値引・付随費用を省いた独立の数値例である。*Standard price*（標準価格）と発注価格はいずれも1,000円、実際に届いた請求書は1,080円とする。standard price で材料を評価するとき、journal entry は次のようになる。
#table(
  columns: (0.9fr, 1.7fr, 1.4fr),
  table.header([業務], [Debit（円）], [Credit（円）]),
  [Goods receipt], [Inventory　1,000], [GR/IR　1,000],
  [Invoice receipt],
  [GR/IR　1,000 #linebreak() Price difference　80],
  [Supplier　1,080],
)
差額80円は発注価格と請求価格の差である。standard price のもとでこの例の材料の帳簿価額は1,000円のままである。*Moving average price*（移動平均価格）を採用すると、同じ価格差が在庫評価に影響しうる。月末に GR/IR に credit balance（貸方残高）がある場合、未着の仕入請求書は考えられる原因の一つである。どの納品が残っているかは、発注明細を照合して確かめる。
#source(
  [標準価格・移動平均価格の仕訳例],
  "https://learning.sap.com/courses/describing-master-data-for-sourcing-and-procurement/maintaining-product-master-data_d2afaa5c-c344-4d00-851f-f117ad075d77",
)

*照合してから支払う理由*　請求額の正しさに疑義があっても、債務として記帳することと、支払を許可することは別の判断である。数量差や価格差による payment block（支払保留）が付いた請求を *Supplier Invoices List*（F1060A）から開き、購買部門の確認後、権限を持つ担当者が支払を許可できる。この操作ではヘッダの payment block を解除した後も、明細に理由が表示されうる。一方、Release Blocked Invoices（MRBR）が理由を再検査し、無効になった理由を削除する経路もある。本書の `bill` は一回の goods receipt を参照して仕入先への債務を記帳し、`pay` は未決済の当該請求を全額支払う。@partial-bills の Rust 例では、一入荷を複数の仕入請求に割り当てる。発注明細に単一の上側許容率を持たせ、請求時に超過すれば自動保留を置く。SAP の複数の保留理由、再検査、担当者の権限は公式資料で照合する。
#source(
  [仕入請求の支払保留解除],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/ea000f40b88b4ff6b75e630aa2cf0e39.html",
)
#source(
  [MRBR による再検査],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/74497657a11a0522e10000000a44147b.html",
)

== Production order に集まる原価

*Bill of materials*（部品表）は製品を構成する材料を、*routing*（作業手順）は工程の順序を定める。*Production version*（製造バージョン）は代替部品表と作業手順等を結び付け、有効期間やロットサイズ範囲を持つ。同じ自転車でも、今月の小ロットと翌月の量産で異なる工程を選べる。予定数量から所要車輪数を計算する段階と、実際に払出した数量を登録する段階は区別する。
#source(
  [部品表と工程],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/4032610758dc437089f0c28320eec93f/c8072e27231d435c8b3ae01e000f1441.html?version=2608.500",
)
#source(
  [製造バージョン],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/2bba750d1e124e1ea2a039bb1cd9b6c5/c234b8535c39b44ce10000000a174cb4.html",
)

Production order（製造指図）をリリースした後、作業担当者は *Confirm Production Operation*（F3069）で order と operation（工程）を指定して実績を登録する。材料払出と活動の実績により原価が production order に集まる。完成品を入庫すると、その評価額だけ order に credit が記入される。製品を一部だけ入庫した時点では、実際に投入した原価と完成品の評価額は一般に一致しない。
#source(
  [製造の実績登録],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/make-to-stock-production-discrete-manufacturing-bj5-si/confirm-production-operations-for-final-assembly?version=2608",
)
#source(
  [指図別原価と決済],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/4032610758dc437089f0c28320eec93f/a5787e40787a4b4eb7c8c69d1faeba38.html",
)

*Event-Based Production Cost Posting*（業務範囲 3F0）では、設定された処理キーと指図ステータスに従って work in process（仕掛品、WIP）や variance（差異）の認識時点を定める。品目へ決済する指図で、部分納入（PDLV）のときの残高は WIP として扱いうる。最終納入（DLV）または技術的完了（TECO）後は差異計算・決済の対象となる。例えば order type に対する処理キー RSEBW では最終入庫が WIP の解消と差異決済を起動する。ORDMS では担当者が決済ジョブを実行する。本書の `settle-order` は完納後に明示的に差額を振り替える。すでに完成扱いの指図に生じた差額を未完成台数で割ることはできない。*Work in Process – Event-Based*（F3498）で指図の WIP を、関連する伝票フローで材料・活動・入庫による増減を確かめる。
#source(
  [決済の起動条件とステータス],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/4032610758dc437089f0c28320eec93f/1171ebffae444d9fa9072364aae1b070.html?version=2608.500",
)
#source(
  [WIP 照会手順],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/event-based-production-cost-posting-3f0-de/event-based-work-in-process",
)

*Backflush*（バックフラッシュ）は、指定された order または operation の実績登録に伴う構成品の自動払出である。また control key（制御キー）等の設定によって、実績登録時に完成品の goods receipt が自動転記される。本書では、材料、加工、完成のどの時点で金額が変わったかを観察できるよう、`issue`、`labor`、`finish` の三操作を明示する。`labor` では加工費をその場で支払う。SAP の confirmation を銀行からの支払と同一視してはいけない。
#source(
  [実績登録に伴う入出庫],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/2bba750d1e124e1ea2a039bb1cd9b6c5/2d01e2ba9e0e4058bd46cda3c2086bcb.html",
)

== 倉庫から出た台数と、販売先への請求額

Sell from Stock（在庫販売、BD9）では、sales order（受注）から outbound delivery（出荷伝票）を作成する。ピッキング後の goods issue（出庫）により在庫数量が減少し、cost of goods sold（売上原価）を認識する。続いて billing document（販売請求伝票）を会計へ転記すると、accounts receivable（売掛金、AR）が debit、revenue（収益）が credit に立つ。*Create Billing Documents*（F0798）では、請求期日が到来した出荷等を選んで請求伝票を作成する。作成後の会計転記を自動にするかどうかは設定できる。期末に「出荷済みだが未請求」が疑われるときは、出庫と請求の二つの転記日、および請求の会計転記状況を照合する。
#source(
  [出庫と請求の作用],
  "https://learning.sap.com/courses/implementing-sap-s-4hana-cloud-public-edition-sales-fundamental-business-processes/understanding-the-sell-from-stock-process_f487b5b8-429f-4f14-bacf-39d063789bad",
)
#source(
  [請求アプリ],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/a376cd9ea00d476b96f18dea1247e6a5/7dc3125477a98c24e10000000a4450e5.html",
)

AP・AR の総額からは取引先を特定できない。*Reconciliation account*（統制勘定）は、subledger（補助元帳）への転記と並行して更新される G/L account である。仕入先の business partner（ビジネスパートナ）には company code ごとの reconciliation account を登録する。仕入先への手動支払には *Post Outgoing Payments*（F1612）を用いうる。支払提案に基づく自動支払も用意されている。支払処理の後は F0712 で仕入先と基準日を絞り、元の請求明細がなお未決済かを調べる。
#source(
  [統制勘定の意味],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3c916ef10fc240c9afc594b346ffaf77/3d60045826552246e10000000a441470.html",
)
#source(
  [仕入先の登録項目],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/f86dc2eb1f8b48c880a7607213104b27/d8f46a7bd01140868d66999973f509a4.html",
)
#source(
  [手動支払],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/ce12687340f040afb02c3a9d01039a4c/7e968055c4ed8065e10000000a44147b.html",
)

== Partial payment と residual item

AR 担当者は *Post Incoming Payments*（F1345）で company code、posting date、銀行勘定、入金額等を指定し、該当する得意先の open item（未消込明細）を選ぶ。入金額が不足しているときは「差額をいくらと認識するか」と「どの明細を未決済として残すか」の二つを決める。
#source(
  [入金手順],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD_BEST_PRACTICES/93989d2a2525dfad0241175bef4a1f77/40478e97711748b1bc0bfd0a16ba39d8.html?version=2608",
)

*例*　10,000円の一枚の請求に対して6,000円を受け取った。割引、差額の償却、為替差損益を考えない。次表の符号は得意先勘定における debit を正とする。
#table(
  columns: (1.15fr, 2.15fr, 1fr),
  table.header([処理], [処理後の open items], [差引残高]),
  [Partial payment #linebreak() 部分入金],
  [元の請求 ＋10,000円 #linebreak() 入金 −6,000円],
  [4,000円],

  [Residual item #linebreak() 残余明細],
  [新規の residual item ＋4,000円],
  [4,000円],
)
後者では元の請求と入金が消し込まれ、新規明細から *Invoice Reference* で元の請求を参照できる。Reason code（差額理由コード）の設定では *Charge Off* の有無が重要である。償却対象の reason code を指定すると差額が別の G/L account に転記される。residual item として債権を残す場合は償却対象外の reason code を使う。*Manage Customer Line Items*（F0711）で、元の請求、入金、residual item の状態を調べる。
#source(
  [差額理由と処理別の未消込明細],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/1bbe9ae6af1a431aa8584f6edd919918.html",
)
#source(
  [得意先明細照会],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/37e57e54279c2457e10000000a44176d.html",
)

*訂正*　同じ得意先の同額の請求二枚を $A$, $B$ とする。実在する入金を誤って $B$ に消し込んでも、得意先別残高は正しい。SAP の *Reset Cleared Items*（F2223）で消込を取り消し、再び開いた明細から正しい $A$ を選ぶ。この事例で保存すべきものは銀行の入金そのものである。一方、入金自体を誤記した場合は、reset clearing（消込取消）と clearing entry（消込伝票）の reversal（反対仕訳）の両方が必要になりうる。clearing entry に為替差額がある場合、SAP はその reversal を必須としている。異なる得意先に金額を転記した誤りは勘定の帰属まで変えたことになり、消し込む請求を選び直すだけでは訂正できない。
#source(
  [消込の取消と反対仕訳],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/a21af993466648b994144cdd15ab1a39.html",
)
#source(
  [消込アプリの識別番号],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/accounts-receivable-j59-mx/overview-table?version=2608",
)

*未消込と支払期日*　2026-03-10に発行した請求に対し、baseline date（支払期日計算の基準日）を2026-03-10、payment terms（支払条件）を割引なし・30日後払いとする。net due date（全額の支払期日）は2026-04-09である。2026-03-31に open item であっても延滞は生じていない。同じ金額でも、誤ってどちらの請求を消し込んだかにより督促の対象は変わりうる。SAP の *My Dunning Proposals*（F2435）は督促案の通知書をプレビューできる。dunning block（督促保留）は自動督促を抑制する。したがって、未消込残高から直ちに作った一覧を督促状として用いることはできない。
#source(
  [期日計算],
  "https://help.sap.com/docs/sap_s4hana_cloud/918bca53037f408f91a2295d04ac16bc/912acc557b8d8809e10000000a441470.html",
)
#source(
  [督促案の照会、97頁],
  "https://help.sap.com/doc/104d0a6550c281cfa757fed75e815bbb/2608/en-US/J59_S4CLD2608_BPD_EN_BE.pdf",
)
#source(
  [督促保留],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/bac7ffa457804070a4c027bf8a06b1c7.html",
)

== 締めと追跡

*Manage Posting Periods*（F2293）では、posting period variant（転記期間バリアント）と fiscal year variant（会計年度バリアント）を用いて FI の転記可能期間を管理する。原価計算期間には *Manage Posting Periods – Cost Accounting*（F4684）がある。FI の journal entry に reversal を記帳する際、元の期間が閉じていれば、開いている期間の posting date を用いる。MM 起源の伝票を取り消すときには MM 自身の処理で数量その他の値も訂正する。会計上の逆符号だけでは、入庫という事実の取消を表せない。
#source(
  [日本向け期間管理手順],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/accounting-and-financial-close-j58-jp/manage-posting-periods",
)
#source(
  [元伝票と反対仕訳の条件],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/a580d1538cdf4608e10000000a174cb4.html",
)

*Trial balance*（試算表）は同名のアプリ F0996 で ledger（元帳）と period（期間）をそろえて比較する。財務諸表には *Balance Sheet / Income Statement – Multidimensional*（W0161）があり、個別勘定から明細へ進める。Trial balance の一致、購買発注明細ごとの GR/IR 照合、得意先ごとの clearing（消込）の対象の照合は、それぞれ異なる問いに答える。
#source(
  [試算表],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/5fd7a355a1d07b43e10000000a4450e5.html",
)
#source(
  [財務諸表と明細],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/c0c54048d35849128be8e872df5bea6d/d8d608a19a5449f9916fc5a2ff8fb12f.html",
)

*演習*　月末に「入庫済み、仕入請求未着」「完成品を部分入庫、指図は部分納入」「得意先への請求二枚のうち一枚に入金済み」の三件がある。各件において、金額から元の業務事実に戻るために控えるべき識別子を挙げよ。

*解*　第一では購買発注番号と明細、および対応する品目伝票が要る。第二では製造指図と入庫伝票を照合し、数量に加えて指図ステータスを調べる。第三では会社コードと得意先のほか、請求明細と入金明細、および消込伝票の参照が要る。異なる請求に同額を消し込む場合、得意先残高からこの参照を復元することはできない。
