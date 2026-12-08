#import "terms.typ": term

= Finance の発展問題

売掛金の入金額が請求額より少ない。考えられる原因の一つは未払いであり、もう一つは約定どおりの早期支払割引である。また、外貨額が請求どおりでも、本国通貨に直した受取額は請求時の額と一致しないことがある。いずれも差額を生じるが、調べるべき証拠と記入先が異なる。

以下は *SAP S/4HANA Cloud Public Edition 2608.3* を基準にした発展問題である。2026-11-30時点の SAP 公式資料を参照した。金額・期日・耐用月数は各設問の仮定であり、税は捨象する。以下の金額は手計算による。Rust 版では USD 建債権の差額評価と、単一台帳の定額償却を @closing-labs で操作できる。複数通貨・元帳の設定、実際の支払媒体生成、SAP アプリ操作は資料上の比較である。

#let src(title, url) = link(url, text(size: 0.88em)[〔#title〕])

== Payment terms と cash discount

*Payment terms*（支払条件）は、支払期日と、支払の早さに応じた控除条件を定める。*Baseline date*（起算日）からの日数で定める場合、日数・率・全額支払までの日数を個別に保持する。SAP が公開する CDS view `I_PaymentTermsConditions` では、二段階の割引率とそれぞれの日数、net payment days を照会できる。支払条件をマスタから伝票へ初期提案し、伝票ごとに異なる条件を適用することもある。
#src(
  [条件の照会項目],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0f69f8fb28ac4bf48d2b57b9637e81fa/2967c7d8f30642188459c1c69b382449.html",
)
#src(
  [支払条件と割引の記帳],
  "https://learning.sap.com/courses/customizing-core-settings-in-financial-accounting-in-sap-s4hana/configuring-payment-terms-and-cash-discounts",
)

*Cash discount*（早期支払割引）の *gross procedure*（総額法）では、請求時に全額を記録し、決済時に割引額を別勘定へ記入する。売手側では customer への割引、買手側では supplier から受けた割引となる。買手の *net procedure*（純額法）では仕入請求の記帳時に割引相当額を分け、支払時に clearing account を決済する。割引を取り逃がした場合の金額も区別する。実取引では cash discount base amount（割引計算基礎額）が税額を含むかも確認する。
#src(
  [gross と net の仕訳],
  "https://learning.sap.com/courses/invoice-verification-in-sap-s-4hana/applying-cash-discounts",
)

*問*　ホイール店への請求は120,000円である。請求日は2026-04-01、baseline date は2026-04-03とする。10日以内に全額を決済すれば2パーセント引き、以後は30日以内の満額払いとする。2026-04-13に117,600円が振り込まれた場合と、2026-04-14に同額が振り込まれた場合を比較せよ。休日の振替、猶予日数、許容差、追加値引は考えない。

*解*　割引可能な最終日は2026-04-13、net due date（全額支払期日）は2026-05-03である。割引可能期間における満額決済の条件は、請求額を $I$、割引率を $p$、入金額を $R$ として $R + p I = I$ である。割引額は2,400円。13日であれば gross procedure の売手の仕訳は debit に Bank 117,600円と Cash discount granted 2,400円、credit に AR 120,000円となり、未回収額は零である。14日では約定割引は零であり、同じ入金で残る2,400円は未回収である。入金額だけを観測しても、原契約と日付は復元できない。

== Payment proposal と dunning history

買手が *payment proposal*（支払提案）を作るとき、支払対象になりうる supplier の open items を選ぶ。*Manage Automatic Payments*（F0770）では run date と identification で処理を識別し、company code、payment method、next payment date、Docs Entered Up To を指定する。最後の項目と比較するのは伝票を実際に登録した日である。過去日付の請求書が選外なら、*Manage Journal Entries* で creation date を確かめる。支払実行後に作られた payment medium（支払媒体）は *Manage Payment Media* で照会する。銀行が実際に口座から引き落とした事実を照合するには bank statement（銀行取引明細）を要する。
#src(
  [F0770 と支払媒体],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/186460fdc35a4b64a713da9bb00deb1e/45698054f87c033de10000000a441470.html",
)
#src(
  [選外となる条件],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/031c345485b84c8c94265be9ef61d3a8/0bf4918dd83a4e92bc87fc575166e93f.html",
)
#src(
  [支払実行の入力項目],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/automation-of-source-to-pay-with-sap-business-network-42k-kr/schedule-payment-proposals?version=2608",
)
#src(
  [銀行明細の照合],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/918bca53037f408f91a2295d04ac16bc/e042e6cb0bae4718ba0e025825f73e88.html",
)

演習帳簿の #link(<payment-run>)[支払案の選定表]では、同じ transaction で確定する各支払伝票と後日届く bank statement を照合できる。

売手が用いる *dunning procedure*（督促手続）には固有の間隔がある。SAP のトルコ向け標準手順 J59 は、例として14日間隔・四段階の手続を customer master に割り当て、延滞の有無と前回実行日を調べてから提案を生成する。*My Dunning Proposals*（F2435）で対象と通知案を確認する。個別テナントの設定は *Define Dunning Procedures* と *Define Dunning Block Reasons* で調べる。
#src(
  [手続と実行履歴、89頁],
  "https://help.sap.com/doc/63566e6f93090786e9513ae94511780d/2608/en-US/J59_S4CLD2608_BPD_EN_TR.pdf",
)
#src(
  [督促の設定],
  "https://help.sap.com/docs/PRODUCT_ID/918bca53037f408f91a2295d04ac16bc/e616af23d2b947fbb275deb759b7090b.html",
)

*問*　2026-05-08に買手が支払対象を選ぶ。満期到来済みの二件の supplier invoice は2026-05-01付。各80,000円、実登録日は順に2026-05-05と2026-05-07である。Docs Entered Up To は2026-05-06で、ほかの選定条件をともに満たす。選定される金額を求めよ。売手が14日間隔の上記手続で2026-04-27に督促済みの場合、同じ2026-05-08に再督促できるか。

*解*　買手が選ぶのは最初の一件、80,000円である。請求書日付が同じでも実登録日は異なる。売手の前回実行からは11日しかたっていない。延滞が続き、保留等の他条件がなくても、14日間隔を満たすのは2026-05-11からである。買手の支払提案ログと売手の督促履歴とは別の証跡となる。

== Currency type と foreign currency valuation

*Transaction currency*（取引通貨）は元の商取引の通貨であり、*company code currency*（会社コード通貨）は会社コードが金額を集計する通貨である。SAP の currency type では document currency が 00、company code currency が 10、group currency（グループ通貨）が 30 である。USD・JPY・EUR は currency code（通貨コード）であって、この番号とは別物である。同じ USD をある会社では取引通貨に、別の会社では会社コード通貨に用いうる。換算では source currency、exchange rate type と換算日を指定する。帳簿を再現するには、外貨額と換算額のほか、どの日のどの向きの rate かを固定する必要がある。
#src(
  [通貨の種類と換算日],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/5485fb2fbc7e488c8b85b22ee754c7d9.html",
)
#src(
  [レートの用途],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/a376cd9ea00d476b96f18dea1247e6a5/8c01d153c9684608e10000000a174cb4.html",
)

*Foreign currency valuation*（外貨評価）では、評価基準日に未決済の外貨建 open item 等を選び、その日の換算額と従前の評価額の差を扱う。ここでは *Advanced Foreign Currency Valuation* の delta posting（差額転記）を考える。設定では accounting principle と valuation rule を結び付け、対象勘定に financial statement version の semantic tag を割り当てる。*Schedule General Ledger Jobs*（F1927）で company code、ledger、valuation key date を指定する。Update Run を外した test run の結果と、転記が生じる update run の結果を区別する。結果一覧で歴史的レート、評価時点の換算額、前回との差を照合できる。
#src(
  [対象勘定と実行手順],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/accounting-and-financial-close-j58-pe/perform-advanced-foreign-currency-valuation?version=2608",
)
#src(
  [評価結果の読み方],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/9398b21467144284b7315109ea7b8175.html",
)
#src(
  [差額転記と clearing],
  "https://learning.sap.com/courses/performing-financial-closing-configuration/configuring-advanced-foreign-currency-valuation",
)

*問*　自転車を輸出し、2,000 USD を請求した。company code currency は JPY とする。1 USD 当たりの JPY は請求時150、第1回月末147、第2回月末149、全額回収時148である。各月末には当該 receivable が未決済で、当日の rate による測定を行う。異なる通貨間の送金手数料等を零として二回の評価差額と、請求から回収までの累積 exchange difference を求めよ。

*解*　外貨額 $q$ が不変で、第 $t$ 回の rate が $r_t$ なら、JPY で測った値は $V_t = q r_t$ である。従前の評価額を繰り越す場合、その増減は $V_t - V_(t-1) = q (r_t - r_(t-1))$ である。
#table(
  columns: (1.4fr, 1fr, 1.1fr, 1.25fr),
  table.header([時点], [JPY/USD], [価値（JPY）], [前回差（JPY）]),
  [請求], [150], [300,000], [—],
  [第1回月末], [147], [294,000], [−6,000],
  [第2回月末], [149], [298,000], [＋4,000],
  [回収], [148], [296,000], [−2,000],
)
最初の6,000円は代金を回収する前の unrealized exchange loss（未実現為替差損）である。最終的な回収額と請求時の換算額の差は −4,000円であり、前回差の和と一致する。表の最終行 −2,000円は前回決算以後の経済的な増減を表す。個別の realized gain/loss（実現為替差損益）の転記額を読むときは、累積した未実現差額の解消まで含めて伝票を照合する。

SAP の Advanced Foreign Currency Valuation は元の評価対象勘定に差額を記帳する。評価で生じた明細の消込は、元の invoice の消込後に行う評価 run まで残りうる。@closing-labs の Rust 例では、差額を別勘定 1110 に蓄積し、`fx-receipt` の一伝票で実現差額の記帳と 1110 の解消を行う。同じ金額でも、確認する勘定と日付は異なる。
#src(
  [評価対象勘定への転記],
  "https://learning.sap.com/courses/performing-financial-closing-configuration/configuring-advanced-foreign-currency-valuation",
)
#src(
  [評価明細の消込時点],
  "https://userapps.support.sap.com/sap/support/knowledge/en/3650958",
)

一部だけ支払われた場合、Public Edition の partial payment では元の invoice が開いたままなので、その入金時には実現為替差を転記しない。residual payment では元の請求を消し込み、残額を新しい明細に移す。元の明細に関する実現為替差を調べる起点は clearing である。
#src(
  [外貨建て部分入金の挙動],
  "https://userapps.support.sap.com/sap/support/knowledge/en/3687934",
)

*追問*　reporting currency をもう一つ加えたとき、原通貨の評価差だけを現在の rate で換算すれば足りるか。ある金額が期間を通じて100 JPYのままで、追加通貨へ換算する rate が0.006から0.005単位/JPYに変わったとする。

*解*　元の値の差は零である。一方、二時点で評価した追加通貨額は0.60と0.50であり、その差は −0.10である。一般に $x_1 r_1 - x_0 r_0$ を求めるには二時点の rate が要る。SAP の advanced valuation には追加通貨の source currency の設定によって remeasurement が生じる場合がある。
#src(
  [追加通貨の remeasurement],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/8d40434130e546819938dc1272e98427.html",
)

== Parallel ledger と fixed asset

*Accounting principle*（会計原則）は資産をどの基準で認識・測定するかを定める。*Parallel ledger*（並行元帳）は異なる原則による金額を並行して保持する。Public Edition の leading ledger は 0L である。どの ledger が現地基準、どれがグループ基準かは対象 company code の割当で確かめる。評価差を伴わない取引は関連する各 ledger に、特定の原則だけに属する転記は該当する ledger に反映できる。一台の設備について、二つの ledger の残高を足して会社の総資産とすることに意味はない。
#src(
  [ledger の選択と割当],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/08fc513328be4501bf2e42283313b820.html",
)
#src(
  [原則と会社コードの設定],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/f455c1e89c954cdb8feff7abd9541f2a.html",
)

*Fixed asset*（固定資産）としてホイール試験機を取得する。*Manage Fixed Assets*（F3425A）で asset master と valuation 別の価額を参照する。後継の F3425A は2602で登場し、旧版 F3425 は2608から非推奨となった。削除は将来の版で予定されている。*Manage Supplier Invoices*（F0859）からの統合取得では supplier payable と acquisition（取得）を結び付けられる。PO を参照せず二段階で非統合取得する場合、AP の請求と資産取得は同じ clearing account を相手勘定とする。この方式では両伝票でその残高が零となり、当該勘定には open item management を設定しない。いずれも supplier invoice の支払時に設備を取得し直すことはない。
#src(
  [資産の登録と評価額],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/aec7ecb2ee11437bbbc2041572be9612.html",
)
#src(
  [F3425 の非推奨化と後継版],
  "https://help.sap.com/docs/PRODUCTS/ee9ee0ca4c3942068ea584d2f929b5b1/f628435f04a441848b27260b03cbc76c.html",
)
#src(
  [取得取引の経路],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/3cf74e52ecbacc71e10000000a44176d.html",
)

*Depreciation area*（減価償却領域）は、資産の評価額や depreciation（減価償却）を目的に応じて保持する。評価条件には *depreciation key*（償却キー）や *useful life*（耐用期間）がある。2608では depreciation profile への移行が始まり、対象の pilot customer は有効化後に profile を利用できる。以下は depreciation key を使う環境を想定する。取得時の *asset value date*（資産価額日）と depreciation key の period control から償却開始期を決める。*Schedule Asset Accounting Jobs*（F1914）の Depreciation Posting Run に company code、fiscal year、posting period を指定する。test run と本転記のログ、F3425A の取得価額・accumulated depreciation（減価償却累計額）・net book value（帳簿価額）を対応付けて読む。
#src(
  [評価別の設定],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/227f0f8f970a44f88d6c1b875971c306.html",
)
#src(
  [2608 における profile の利用範囲],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/2d07ef1053bf4b2c86f827dae330fcde.html",
)
#src(
  [償却開始期],
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/3e5fcf2c768746049b5627bd5a42f720/9736dd51e2193946e10000000a44538d.html",
)
#src(
  [償却実行とログ],
  "https://help.sap.com/docs/s4hana-cloud-best-practices/asset-accounting-j62-pe/manage-depreciation-run?version=2608",
)

*問*　2026-06-01に稼働した試験機を720,000円で資産計上する。二つの仮想 ledger $A, B$ の双方で取得価額は等しく、残存価額を零とする。償却開始期を6月、月割りの定額法とし、耐用期間をそれぞれ48か月、60か月とする。6月の depreciation expense（減価償却費）と7月末の net book value を求めよ。

*解*　$A$ の月額は $720000 / 48 = 15000$ 円、$B$ は $720000 / 60 = 12000$ 円である。毎月、各 ledger にその金額だけ depreciation expense の debit と accumulated depreciation の credit が生じる。7月末では二期分が計上済みなので、$A$ は690,000円、$B$ は696,000円となる。6,000円の差は一台に対する二つの測定値の差である。取得・支払・償却を混同すると、この差を架空の現金流出として二重に数えてしまう。

== 二つの報告に共通する明細 <extension-ledger-experiment>

11月に点検料 50,000 円を請求し、事務所費 10,000 円を支払った。管理会議では、その販売に伴う保証対応費を 7,500 円と見積もった別の報告も求めている。この演習では比較のため、基礎元帳 0L に保証見積りを記入せず、管理用 #term("extension-ledger") MG に保証費用と引当額の一対を置く。特定の会計基準における引当金の認識要件はこの仮定からは導けない。

基準日 $t$ における科目別の符号付き残高を $b(t)$ とし、MG にだけ記帳した明細の残高を $d(t)$ とする。MG の報告値は $m(t)=b(t)+d(t)$ である。二つの基準で同じ取引を比較する差は $m(t)-b(t)=d(t)$ となる。反対に二つの報告を足すと $2b(t)+d(t)$ となり、基礎元帳の転記を二度数える。

#table(
  columns: (1.5fr, 1fr, 1fr, 1fr),
  table.header([11月末・円], [0L], [差額], [MG]),
  [Revenue], [50,000], [0], [50,000],
  [Operating expenses], [10,000], [0], [10,000],
  [Warranty expense], [0], [7,500], [7,500],
  [Profit], [40,000], [−7,500], [32,500],
)

#raw(
  "mise run erp init mg.db\nmise run erp run mg.db cases/management-ledger.erp\nmise run erp report mg.db 2026-11-30 income 0L\nmise run erp report mg.db 2026-11-30 income MG\nmise run erp report mg.db 2026-11-30 ledger-bridge\nmise run erp account mg.db 2026-11-30 5120 MG\nmise run erp trace mg.db EST 2026-11-30",
  block: true,
  lang: "sh",
)

2026-12-02、見積りを 6,200 円に改める。MG で以前の伝票を反対仕訳し、6,200 円を改めて転記する。12月だけを見ると費用は 1,300 円減少し、MG の月次 profit は 1,300 円である。二か月を通した profit は 33,800 円。0L の二か月の profit は 40,000 円である。受領した代金は両方の報告に現れるが、得意先との取引は一回である。12月末の Bank に二元帳の差があるかを確かめよ。

SAP S/4HANA Cloud Public Edition 2608 では、extension ledger は基礎となる ledger の設定と明細を報告時に引き継ぎ、自身には差分を保存する。基礎元帳の上に複数の extension ledger を設けられる。得意先・仕入先の reconciliation account と open-item-managed G/L account への転記には制約があり、Asset Accounting とも統合されない。別通貨や別 fiscal year variant を独立に持つ non-leading standard ledger との相違は、元データをどこに置き、何を継承するかにある。SAP の手動 journal entry では対象となる ledger group も確かめる。本例は、暦年と JPY を共有し、通常仕訳とその反対仕訳を記録する一層の MG を実装した。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/f2a1f5756fa148c8ae8ec338a2653fad.html")[SAP Help, Extension Ledger] ／ #link("https://learning.sap.com/courses/detailing-configuration-of-r2r-posting-processes/defining-and-using-extension-ledgers_c05ca87b-a24e-44d5-9450-a63549417534")[SAP Learning, Defining and Using Extension Ledgers]

== 同じ残高を戻す二つの取消 <case-negative-turnover>

2026-12-31、口座に存在しない二件の支払を、それぞれ二千四百円の費用として記帳した。年が明けてから控えを調べると、どちらも重複入力であった。元の二伝票 DUP-A、DUP-B は締めた12月に残す。2027-01-02、前者は通常の reversal、後者は *negative posting*（マイナス転記）で取り消す。

一つの勘定について、借方と貸方の取引高を $(d,c)$ とし、残高の増減を $b(d,c)=d-c$ とする。ここで $d,c$ は符号付きの整数である。借方に $x>0$ を誤記したとき、通常の取消は貸方に $x$ を記入する。マイナス転記による取消は借方取引高から $x$ を引く。二つの経路を、誤記前を左端として書くと
$
  (d,c) & → (d+x,c) → (d+x,c+x), \
  (d,c) & → (d+x,c) → (d,c).
$
両方の終点で $b=d-c$ が成り立つ。一方、終点の借方取引高の差は $x$ である。従って貸借対照表が元に戻ったことから、取引高まで元に戻ったとはいえない。この二つの主張は Lean の `NegativePosting` で確かめられる。

#table(
  columns: (1.7fr, 1fr, 1fr, 1fr, 1fr),
  table.header(
    [1月の取消伝票],
    [費用の借方取引高],
    [費用の貸方取引高],
    [預金の借方取引高],
    [預金の貸方取引高],
  ),
  [ORD（通常）], [0], [2,400], [2,400], [0],
  [NEG（マイナス）], [−2,400], [0], [0], [−2,400],
)
1月の費用勘定は当期借方 −2,400 円、当期貸方 2,400 円、差引 −4,800 円となる。設立以来の同じ勘定を調べれば借方・貸方の取引高は各 2,400 円、残高は零である。12月末日を基準日に戻すと、費用はなお 4,800 円である。期間の選択を取引高の二つの数字とともに記せ。

月 $m$ の借方・貸方取引高を $D_m,C_m$、月末の借方を正とする残高を $B_m$ とおく。年度期首残高を $B_0$ とすれば
$ B_m = B_(m-1) + D_m - C_m. $
月の途中に基準日を置くときは、最後の月の和をその日で打ち切る。1月2日の預金勘定 1000 は前年から 45,200 円を引き継ぎ、$45 200 + 2 400 - (-2 400) = 50 000$ 円となる。費用勘定 5100 の年度期首は零であり、同じ日に $0 + (-2 400) - 2 400 = -4 800$ 円となる。1月1日に照会した場合の二つの残高はいくらか。

SAP の *Display G/L Account Balances*（F0707A）では、会社コード、元帳、会計年度、期間を選び、期間の取引高から明細に進める。本書では暦年の1月から12月を通常期間とし、金額は JPY で表示する。演習画面で `FAGLB03 1000 2027-01-02 0L` を実行し、1月の貸方から NEG、その参照元から DUP-B をたどれ。
#link(
  "https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/651d8af3ea974ad1a4d74449122c620e/7a0c8054747b053de10000000a441470.html",
)[SAP Help · Display G/L Account Balances]

```sh
mise run erp init correction.db
mise run erp run correction.db cases/negative-posting.erp
mise run erp report correction.db 2027-01-31 posting-figures
mise run erp account-periods correction.db 2027-01-02 1000 0L
mise run erp report correction.db 2027-01-31 fiscal
mise run erp report correction.db 2026-12-31 trial
mise run erp trace correction.db NEG
```

SAP S/4HANA Cloud Public Edition では、会社コード、伝票タイプ、取消理由の設定を用途に応じて確かめる。Negative posting を示す明細では転記キー、借貸区分、金額の符号を併読する。2608 の Posting API の説明では、正の金額と H、又は負の金額と S の組合せが negative posting に当たる。帳簿上の取引高への寄与と、個々の画面・API に現れる欄の表示とは区別を要する。本演習の `negative-reverse` は L001 の一般仕訳、費用、出資の三種を対象とし、理由には DUPLICATE 又は WRONG-ACCOUNT を記録する。実装固有の伝票番号と理由は SAP の設定値とは別に定めた。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/8a5da6952ae44ea794d87d244c82fcb6.html")[SAP Help · Negative Postings]　#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/75295ae1ef4a44d9972df8ebd0f64a44.html")[明細の表示]　#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/ee9ee0ca4c3942068ea584d2f929b5b1/4c8919e7ef1142259af59b9ed1e2dce8.html")[2608 の API 入力検査]

== 仕訳を申請した日と転記した日 <journal-verification>

*定義.*　*Journal entry verification*（仕訳の検証）とは、申請者が提出した仕訳を処理担当者が調べ、転記の可否を判断する手続である。*Four-eyes principle*（二者による確認）を課すとき、申請者 $a$ と判定者 $b$ は $a != b$ を満たす。両者が別人であることと、借方合計が貸方合計に等しいことは独立の条件である。45,000円を両側に記入しても貸借は一致する。銀行通知が4,500円なら証憑との照合で誤りが見つかる。

S/4HANA Cloud Public Edition 2608 の標準例では、申請者は *Verify General Journal Entries – For Requester*（F2547A）から提出し、担当者は *Verify Journal Entries in General Ledger – For Processor (Inbox)*（F2728）で承認、差戻し、保留を選ぶ。担当者の判定結果は *Outbox*（F2729）でも調べられる。ワークフローの設定と担当者の決定が必要であり、申請者自身は自分が提出した仕訳を審査できない。承認時の転記処理に失敗した状態が *Failed*、審査者が差し戻した状態が *Rejected* である。どちらも申請者の修正・再提出を要する。
#link(
  "https://help.sap.com/doc/fd6535d7e3d2e09091c753cde458a335/2608/en-US/1GA_S4CLD2608_BPD_EN_NL.pdf",
)[〔SAP・2608 の標準業務例 1GA〕]
#link(
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/f93a8ef54de144c8befe6eb64624e319.html",
)[〔SAP・申請の状態遷移〕]
#link(
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/5c67982146f842cabcb732bb02e120e4.html",
)[〔SAP・処理担当の受信箱と送信箱〕]

*例.*　組立部門の手数料について、銀行通知 FEE-731 の証憑日は7月30日、金額は4,500円とする。次表の「元帳への加算」は当該操作で生じた費用の借方額である。

#table(
  columns: (auto, auto, 1fr, auto),
  table.header([*操作日*], [*版*], [*判定と根拠*], [*元帳への加算*]),
  [2026-07-30],
  [JV-731],
  [45,000円で提出。銀行通知と一桁違い、金額相違で差戻し。],
  [0 円],

  [2026-07-31], [REV-2], [4,500円に訂正して再提出。7月の帳簿を締める。], [0 円],
  [2026-08-01],
  [REV-2],
  [担当者は承認したが、指定した7月31日の転記期間が閉じている。],
  [0 円],

  [2026-08-01],
  [REV-3],
  [この事例では責任者が8月1日付の計上を指示した。再提出・承認を経て CHECK-3.GL が生成される。],
  [4,500 円],
)

仕訳の借方は費用勘定5100（原価センタ ASSY）、貸方は預金勘定1000である。各提出版を $v$、その借方額を $d(v)$、元帳に転記された版の集合を $P$ と書く。この証憑から費用に加わる額は $sum_(v in P) d(v) = 4 500$ 円となる。提出履歴の三つの金額を足した54,000円を費用としてはならない。再申請の前には元の証憑と転記期間を確認する。計上日の変更には、当該会社の期間帰属に関する判断が要る。

*命題.*　同じ提出版について、同じ担当者が承認操作を繰り返しても元帳への加算は一度に限る。実際、最初の承認で版は Posted または Failed に移る。いずれも次の承認を受け付ける Submitted 状態ではない。失敗の原因が後で解消しても、元の版の判定は変わらない。この状態遷移について `Verification.decision_replay` が成立する。

*照会.*　教材の `journal-verification` は操作日までに行われた申請・判定を返す。帳簿の残高は仕訳の転記日で集計する。例えば開いている7月29日を指定した仕訳が7月31日に承認されれば、その後に再計算した7月29日の残高にはその仕訳が含まれる。7月29日に当時の担当者が見た画面を復元するには、当時の帳票または登録時点を含む記録を要する。教材の各会社では一人の学習者が役を交替し、提出時に指定した一人が判定する。実機では担当チーム・代理・条件ごとの経路の設定が関わる。

#pagebreak(weak: true)
== どの月末締めが転記を止めたか <period-inquiry>

対象とする転記日を $p$、照会の基準日を $a$ とする。教材の一会社について、月末締めを記録した日付の集合を $C$ と置く。$a$ の終了時点で $p$ が締められていたことの必要十分条件は、$p <= c <= a$ を満たす $c in C$ が存在することである。そのような $c$ のうち最小の日付に属する伝票が、初めて $p$ を締めた伝票である。過去の基準日 $a$ よりも後の締めだけを追加しても、この答えは変わらない。日付の昇順の記録に対するこの性質を Lean の `PeriodClose.future_closes_preserve_inquiry` に示す。

L001 で $p$ を7月31日とする。$a$ が7月30日ならこの条件を満たす $c$ はない。$a$ が8月1日なら JUL-CLOSE が該当する。通常業務の `F2293 2026-07-31 2026-08-01` はこの問いを解く。照会した日と閉鎖の根拠を示すには、会社コード、転記日、基準日、締め伝票の四つを記録する。親会社 H001 の結論は H001 の帳簿から求める。

*例.*　次の表では、工場の7月の締めを JUL-CLOSE、8月の締めを AUG-CLOSE とし、6月までの締め記録を持たない帳簿を考える。

#table(
  columns: (auto, auto, 1fr, 1fr),
  table.header(
    [*調べる転記日*],
    [*照会の基準日*],
    [*対象日を初めて締めた伝票*],
    [*締め済み最終日*],
  ),
  [2026-07-31], [2026-07-30], [該当なし], [該当なし],
  [2026-07-31], [2026-08-01], [JUL-CLOSE], [2026-07-31],
  [2026-07-31], [2026-08-31], [JUL-CLOSE], [2026-08-31],
  [2026-08-01], [2026-08-31], [AUG-CLOSE], [2026-08-31],
)

第三行で締め済み最終日だけが変わる。JUL-CLOSE は7月末までの全日を対象にした締めであるから、8月の締めを追加しても7月31日を初めて締めた伝票は JUL-CLOSE のままである。第一行の Open は7月30日までの記録についての答えであり、7月31日当日の転記を約束するものではない。

SAP の *Manage Posting Periods* では、転記期間バリアントについて通常期間、調整期間、CO 関連期間を設定できる。したがって実機の調査では、会社へのバリアントの割当、対象勘定、必要な権限、設定の変更履歴までを確かめる。上の必要十分条件は、月末締めが一社の全勘定に及び、後で期間を再開しないという教材の仮定による。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/a11940e4f97143d98a82e4741827e580.html")[〔SAP・期間の開閉〕]　#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/0fa84c9d9c634132b7c4abb9ffdd8f06/f2cb4b39a1b947808aebda5dcdd05ceb.html")[〔SAP・変更履歴の照会〕]
