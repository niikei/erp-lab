#import "style.typ": matrix, note
= 一枚の伝票から読む SAP の構造 <architecture>

== 三つの層と一回の照会

工場の経理から「7月31日の銀行手数料600円は、どの勘定に入ったか」と電話がある。担当者は会社コード、会計年度、伝票番号を聞き、明細を開く。この操作で、画面を描く場所、閲覧の可否を決める場所、記録を保持する場所はどこか。

*Presentation layer*（表示層）は利用者の入力を受けて結果を描く。*Application layer*（アプリケーション層）は入力の解釈、権限検査、業務処理を担う。*Database layer*（データベース層）はデータを保持し、要求された検索や集計を実行する。層は役割の区分である。たとえば一つの application server instance の中にも、要求を振り分ける dispatcher と、割り当てられた処理を実行する work process がある。以下では SAP S/4HANA のオンプレミス構成を例にとる。#link("https://help.sap.com/docs/ABAP_PLATFORM/ff18034f08af4d7bb33894c2047c3b71/f9e2350eca7f4a109eb0a7bc63135e27.html")[SAP Help · Architecture of AS ABAP]

#v(3mm)
#image(
  "figures/sap-architecture.svg",
  width: 100%,
  alt: "SAP GUI と Fiori の要求が AS ABAP の Dialog Work Process に渡り、HANA のテナントへ至る構成。破線はグループログオン時の問い合わせ。",
)
*図 19.1　伝票照会のシステム構成.*　実線は照会要求の向き、破線はグループログオン時の接続先照会を示す。ブラウザ側は Gateway Foundation を組み込んだ embedded deployment とし、ICM に直接接続する例を描いた。応答はそれぞれの入口を通って利用者に戻る。

#link(<aoba-network>)[青葉自転車工業のホスト・ネットワーク配置例]を用いて、接続先を具体的に追う。

#block(sticky: true)[*設例　青葉自転車工業の本社と工場*] <aoba-network>

青葉自転車工業は本社で経理を、組立工場で購買と入庫を担当する架空の企業である。工場の会社コードを `L001`、本番の SAP システム ID を `PRD` とする。会社コードは会計上の単位、システム ID は稼働環境の識別子である。7月31日、本社の担当者は SAP GUI の FB03 から、工場の担当者はブラウザの Fiori から、同じ手数料伝票を照会した。両者の TCP セッションはどのホストで終わるか。

#image(
  "figures/aoba-prd.svg",
  width: 100%,
  alt: "青葉自転車工業の社内構成。GUI は ASCS01 に接続先を問い合わせて PAS 00 へ接続する。ブラウザは DMZ の Web Dispatcher と AAS 02 の ICM を経由する。いずれも Work Process が HANA の業務テナントを読む。",
)
#link("https://niikei.github.io/erp-lab/figures/aoba-prd.svg")[社内配置図を拡大]　#link("https://niikei.github.io/erp-lab/figures/aoba-landscape.drawio")[draw.io 編集用原図（2シート）]

*ホストとインスタンス.*　`cs01` は仮想マシンの名前であり、`ASCS01` はそこで動く ABAP SAP Central Services のインスタンスである。Message Server は登録されたアプリケーションインスタンスの情報を持ち、Enqueue Server は SAP の論理ロックを管理する。FB03 の画面を処理するのは `app01` または `app02` の Dialog Work Process である。Primary Application Server（PAS）にも Additional Application Server（AAS）にも Dispatcher、ICM、RFC Gateway、Work Process がある。AAS は平時から要求を処理する。この例では GUI に PAS、今回の Fiori 要求に AAS が選ばれた。次のログオンで同じ接続先が選ばれるとは限らない。#link("https://learning.sap.com/courses/technical-implementation-and-operation-i-of-sap-s-4hana-and-sap-business-suite/explaining-the-basic-architecture-of-as-abap-and-as-java")[SAP Learning · Basic Architecture of AS ABAP]

#matrix(
  ([接続開始元 → 宛先], [この設例の終点], [照会の際に突き合わせる記録]),
  (
    (
      [GUI → Message Server],
      [cs01 · TCP 3601],
      [ログオングループ FI、選択されたホストと番号。固定インスタンス指定ではこの照会を省く。],
    ),
    (
      [GUI → ABAP Dispatcher],
      [app01 · TCP 3200],
      [選択先が AAS 02 なら 3202。接続先照会の成功と、その後の DIAG セッション成立を別々に確かめる。],
    ),
    (
      [ブラウザ → Web Dispatcher → ICM],
      [edge01 · HTTPS 443 → app02 · HTTPS 44302],
      [外側と内側は別の TLS 接続。到達した仮想ホスト・パスと ICM 側の受信時刻を照合する。],
    ),
    (
      [ABAP Work Process → HANA],
      [db01 · テナント PRD の SQL ポート],
      [テナント名と実際に割り当てられた SQL_PORT を運用台帳や M_SERVICES で確認する。],
    ),
  ),
)
ホスト名、プライベートアドレス、サブネット、待受設定はこの企業の設計例である。番号 00 と 02 はアプリケーションインスタンス、01 は ASCS の番号である。ICM の HTTPS 待受と証明書はここでは構成済みとする。HANA は別の番号体系を持ち、テナントの SQL ポートは生成履歴や設定で異なる。#link("https://help.sap.com/docs/SAP_NETWEAVER_750/864321b9b3dd487d94c70f6a007b0397/4ec26cdc58e968b9e10000000a42189e.html")[SAP Help · AS ABAP Ports] ／ #link("https://help.sap.com/docs/r/6b94445c94ae495c83a19646e7c3fd56/2.0.08/en-US/440f6efe693d4b82ade2d8b182eb1efb.html")[SAP HANA · Port Assignment in Tenant Databases]

*障害票.*　「FI グループでログオンできないが、app02 を指定すると FB03 が開く」と連絡が来た。後者は app02 の Dispatcher、そこでの処理、今回の DB 照会までが成功したという証拠である。まず前者の接続先名・Message Server のサービス・グループ登録を確認する。ASCS の障害を一台の AAS 増設で解消できるか。AAS を増やしても失われた中央サービスは引き継げない。高可用化では ASCS の引継ぎ、Enqueue Replication Server（ERS）によるロック表の複製、HANA のシステムレプリケーションをそれぞれ設計する。二つの可用性ゾーンに展開する実例では、クラスタが ASCS のホスト障害に対処する一方、追加のアプリケーションサーバーは利用者が再接続して業務を続ける経路を提供する。#link("https://aws.amazon.com/blogs/awsforsap/improve-your-sap-business-process-resilience-with-amazon-cloudwatch-application-insights/")[AWS for SAP · SAP business process resilience, 図1]

*運用端末で図を確かめる.*　接続できた app02 から、`SMLG` で FI グループに割り当てたインスタンス名を控える。`SM51` に並ぶのは Message Server に登録したアプリケーションインスタンスである。この設例で期待する行は app01 と app02 であり、中央サービスを置いた cs01 は行数に加えない。app02 の行から `SM50` を開けば、そこで動く Work Process を確かめられる。同じ行から `SMICM` を開けば工場のブラウザ要求を受ける ICM に進める。問い合わせのときは画面名と一緒にホスト名・インスタンス番号・観測時刻を記録する。#link("https://help.sap.com/docs/ABAP_PLATFORM_NEW/e067931e0b0a4b2089f4db327879cd55/47a032c0305e0b3ae10000000a42189d.html")[SAP Help · Application Server Instances] ／ #link("https://help.sap.com/docs/SUPPORT_CONTENT/basis/3354611686.html")[SAP · Tcodes for System Maintenance]

*実際の構成図を読む.*　青葉の図で cs01 を囲み、その役割を二つの公開資料で探す。SAP の ERS 教材では、ロック表を持つ側とその複製を保持する側が描き分けられる。Google Cloud の S/4HANA 参照構成では、ASCS と ERS をどのゾーンに配置するかまで追える。どのインスタンスが何を記憶するかと、どのホストを失ってもそれを引き継げるかは別々の設計問題である。#link("https://learning.sap.com/courses/technical-implementation-and-operation-ii-of-sap-s-4hana-and-sap-business-suite/managing-an-enqueue-replication-server-ers--2")[SAP Learning · Managing an ERS] ／ #link("https://docs.cloud.google.com/sap/docs/architectures/sap-s4hana-on-gcp")[Google Cloud · S/4HANA reference architecture]

*同じ会社の BTP 接続.*　工場ポータルを BTP に置いた場合を考える。認証では Identity Authentication が企業 IdP を信頼する。本設例では企業 IdP に Microsoft Entra ID を使い、ポータル側は OIDC でサインインする。伝票を読むとき、ポータルは Destination の接続情報と Connectivity を使う。社内の Cloud Connector が外向きに確立したトンネルの中を、業務要求は BTP から社内へ進む。到達先の公開設定、ABAP ユーザーへの対応付け、会社コードに対する権限検査は各段階の記録で確かめる。#link("https://help.sap.com/docs/connectivity/sap-btp-connectivity-cf/cloud-connector-faq")[SAP Help · Cloud Connector FAQ]

#image(
  "figures/aoba-cloud.svg",
  width: 100%,
  alt: "工場ポータルの信頼関係と通信経路。Cloud Connector から BTP に TLS トンネルを確立し、伝票照会要求を BTP から社内の Web Dispatcher、AS ABAP に渡す。",
)
#link(
  "https://niikei.github.io/erp-lab/figures/aoba-cloud.svg",
)[クラウド接続図を拡大]


#pagebreak()
== SAP GUI で伝票番号を渡す

SAP GUI for Windows で logon group を選ぶと、まず Message Server に接続先を問い合わせる。選ばれたインスタンスへの接続は通常そのセッション中続く。接続先のインスタンスを初めから指定する direct logon もある。#link("https://help.sap.com/saphelp_gbt10/helpdata/en/45/081a91f8bb27b5e10000000a1553f7/content.htm")[SAP Help · Dialog Service and Logon]

#matrix(
  ([時点], [要求の行先], [得られるもの]),
  (
    ([グループログオン], [SAP GUI → Message Server], [接続先インスタンス]),
    (
      [FB03 で実行],
      [SAP GUI → Dispatcher → Dialog Work Process],
      [画面入力に対応する処理],
    ),
    (
      [データの読出し],
      [ABAP のデータベースインタフェース → HANA],
      [条件に対応する行],
    ),
    ([応答], [AS ABAP → SAP GUI], [伝票ヘッダと明細の画面]),
  ),
)

GUI と Dispatcher の対話には DIAG が使われる。TCP はこの通信を運ぶ。Secure Network Communications（SNC）を構成すると、設定した保護レベルに応じて認証、完全性の保護、暗号化を適用できる。画面を一度開いたという事実から SQL の実行回数は求まらない。#link("https://help.sap.com/saphelp_scm700_ehp02/helpdata/EN/dd/2e029250f64ed682e1b2f3eda66fca/content.htm")[SAP Help · SNC for SAP GUI]

== ブラウザで同じ伝票を読む

SAP Fiori のうち、ブラウザ上の SAPUI5 アプリが OData サービスを使う場合を考える。Embedded deployment では Gateway Foundation と業務処理が同じ ABAP システムにある。Hub deployment ではフロントエンドと業務システムの間にも通信が生じる。#link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/22bbe89ef68b4d0e98d05f0d56a7f6c8/24d9ac6065954bf7a61f2dc9040f7870.html")[SAP Help · SAP Gateway and OData]

+ ブラウザで動く SAPUI5 が、選んだ伝票のデータを要求する。OData はデータを資源として扱う規約であり、この例ではその要求を HTTPS で送る。
+ ABAP インスタンスの Internet Communication Manager（ICM）が HTTP 通信を受ける。前段に SAP Web Dispatcher がある構成では、そこが要求を受けて ICM へ転送する。
+ ABAP の Internet Communication Framework（ICF）が URL に対応するハンドラに処理を渡す。Gateway Foundation が OData 要求を解釈し、業務サービスが権限と照会条件に従ってデータを読む。
+ 応答には伝票の値が入る。ブラウザ内の SAPUI5 がその値を項目に割り当てて描く。アプリの起動に成功した後でも、明細を取得する要求だけが失敗することがある。#link("https://help.sap.com/docs/ABAP_PLATFORM_NEW/bd78479f4da741a59f5e2a418bd37908/5a915311b729421089f7706f9ee6771e.html")[SAP Help · ICM] ／ #link("https://help.sap.com/saphelp_em700_ehp01/helpdata/en/48/1acd966b624c1de10000000a42189b/content.htm")[HTTP Request Processing]

#pagebreak()
== 待受ポートから何が分かるか

#matrix(
  ([接続先], [ポートの例], [役割]),
  (
    ([Dispatcher], [32NN], [GUI の対話]),
    ([RFC Gateway], [33NN], [RFC 通信]),
    ([Message Server], [36NN], [ログオン先の照会など]),
    ([ICM], [80NN ／ 443NN], [HTTP ／ HTTPS。設定で決まる]),
    ([HANA SQL], [テナントの設定による], [データベース接続]),
  ),
)

NN は接続先の二桁のインスタンス番号を表す。たとえばアプリケーションインスタンス 02 の標準 Dispatcher は TCP 3202 である。ASCS に属する Message Server や、別ホストの HANA に同じ 02 を代入する根拠はない。RFC Gateway と、OData を扱う SAP Gateway Foundation は役割も入口も異なる。SQLDBC は HANA クライアントのインタフェース名である。#link("https://help.sap.com/docs/security/575a9f0e56f34c6e8138439eefc32b16/616a3c0b1cc748238de9c0341b15c63c.html")[SAP · TCP/IP Ports] ／ #link("https://help.sap.com/docs/r/6b94445c94ae495c83a19646e7c3fd56/2.0.08/en-US/440f6efe693d4b82ade2d8b182eb1efb.html")[HANA · Tenant Ports] ／ #link("https://help.sap.com/doc/b01bb8ddc72e41f795034092b9bf541d/2.12/en-US/SAP_HANA_Client_Interface_Programming_Reference_en.pdf")[HANA · Client Interfaces]

== ヘッダ一件と元帳の明細

同一クライアント内で伝票を識別する組を $k = (c, y, n)$ と書く。$c$ は会社コード、$y$ は会計年度、$n$ は伝票番号である。BKPF のヘッダからは $k$ に対して転記日や伝票タイプが一つ定まる。BSEG が保持するのは業務上の会計伝票明細である。ACDOCA の行には元帳の区別があり、Universal Journal の明細額や勘定を読める。SAP の CDS view `I_JournalEntryOperationalView` はこれら三者を関連付けて公開する。#link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/6b356c79dea443c4bbeeaf0865e04207/8444cd578b90a856e10000000a44147b.html")[SAP Help · Journal Entry: Operational View] ／ #link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/3eb1567cf97543c08087efb0936964e6/8b8e5695c4dc4749a706f9fa2f6bda92.html")[Universal Journal FAQ]

*例.*　一つの元帳、会社コード通貨 JPY で、手数料を $+600$、預金の減少を $-600$ と書く。伝票の符号付き合計は零である。両方の行を誤って二度ずつ数えても合計は零のままだが、費用は1,200円と出る。BSEG と ACDOCA を伝票キー $k$ だけで結び、両側に二行ずつある場合、結果は $2 times 2 = 4$ 行になる。照合では、どの元帳のどの明細を一行と数えたかを先に記す。

== 元帳明細の列を読む <ledger-fields>

青葉自転車工業で、#link(<case-plant-distribution>)[工場共通の電力費]を組立・仕上・梱包に配賦した。経理から「どの勘定に、どの部門の負担として記帳したか」と尋ねられた。確定配賦 `METER` の組立部門の明細を一行取り出し、次のように読む。ここでは会社コードと元帳を固定し、金額に関する列は省いた。

#matrix(
  ([ACDOCA の列], [英語名], [この行から分かること]),
  (
    ([`RBUKRS`], [Company Code], [`L001`。どの会社の帳簿か。]),
    ([`RLDNR`], [Ledger in General Ledger Accounting], [`0L`。どの元帳か。]),
    ([`RACCT`], [Account Number], [`5100`。どの勘定か。]),
    ([`RCNTR`], [Cost Center], [`ASSY`。組立部門が負担する。]),
    ([`SCNTR`], [Sender Cost Center], [`UTIL`。工場共通から配賦した。]),
  ),
)

*実習.*　#link("https://niikei.github.io/erp-lab/play/academy.html?station=plant-services")[電力費の配賦演習]で確定配賦を記帳した後、次の SQLite 文を一行で入力せよ。同じ伝票を自由操作の会社に登録してあれば、`SE16H ACDOCA RCNTR=ASSY SCNTR=UTIL` でも同じ条件で抽出できる。

```sqlite
SELECT LAB_ID, RACCT, RCNTR, SCNTR, HSL
FROM ACDOCA
WHERE RCNTR = 'ASSY' AND SCNTR = 'UTIL'
ORDER BY BUDAT
```

仮配賦 `EST`、その取消 `UNDO`、確定配賦 `METER` の順に三行が現れる。どの行も勘定は 5100 である。教材では取消行に元の配賦関係を残すため、最初の二行は同じ原価センタの組を持ち、金額の符号が反対になる。

*R と S.*　特殊目的元帳（Special Purpose Ledgers, FI-SL）の設計から始めよう。Account を `ACCT`、Cost Center を `CNTR` と表す。同じ種類の項目を受け手（Receiver）と送り手（Sender）の両方について記録するには、それぞれの先頭に R と S を付ければよい。SAP の例では勘定の対が `RACCT` と `SACCT`、原価センタの対が `RCNTR` と `SCNTR` である。#link("https://help.sap.com/docs/PRODUCT_ID/49fc4b036bc14cceb9bcf1a45e472f20/cabad953189a424de10000000a174cb4.html")[SAP · Object Tables] ／ #link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/b6995ca88c524372b0609345b693f8d5/cdbad953189a424de10000000a174cb4.html")[Summary Tables]

この対は綴りを思い出す手掛かりになる。ACDOCA での列の意味は表ごとに確かめる。たとえば、手数料の借方明細にも預金の貸方明細にも `RACCT` がある。R の一文字から借方と貸方を区別することはできない。配賦元が記録されていない明細では `SCNTR` は空欄になりうる。#link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/f5d3e1005efd4e86acf9a65abf428082/233bff6aefbc4354930b21b45fc17c02.html?version=2025.000")[SAP · ACDOCA の勘定と原価センタ] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/1cbcff7ccd35405ab445b223c1ab1588/cb2b3307a05c4d669d04d2bf13c26b38.html?locale=de-DE")[SAP · Empfängerbasis]

*問.*　伝票ヘッダから会社を読み、その会社の元帳 0L で勘定別に明細を集めたい。どの列を用いるか。

*解.*　会社コード（Buchungskreis）は `BKPF-BUKRS` と `ACDOCA-RBUKRS` で照合する。元帳を `RLDNR` で選び、`RACCT` を集計の軸とする。旧利益センタ会計の表 GLPCA にも `RBUKRS`（Company Code）と `SBUKRS`（Sender Company Code）の対がある。ここから `RLDNR` の R の由来までは決められない。「この Record はどの Ledger にあるか」はこの列を覚えるための語呂である。#link("https://help.sap.com/docs/BI_CONTENT_757/a8bf810ad0e94bb4a6527e93881dab18/2d508853f65d3d58e10000000a174cb4.html?locale=en-US")[SAP · Profit Center Accounting, Line Item] ／ #link("https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/5e23dc8fe9be4fd496f8ab556667ea05/fd580cf2e367456c814bb637ff36032c.html")[SAP · Company Code and Ledger] ／ #link("https://niikei.github.io/erp-lab/code-desk/?practice=acdoca")[ACDOCA の列を練習する]

== 一方の画面だけで読めないとき

*問.*　09:14、同じ利用者が FB03 で工場の伝票を開いた。09:15、Fiori には一覧が表示されたが、同じ伝票の明細を開くとエラーになった。最初にどの記録を突き合わせるか。

*解.*　成功した照会のシステム、クライアント、会社コード、年度、番号を控える。ブラウザ側でも接続先と利用者を照合し、明細を要求した時刻、サービス、HTTP の応答を調べる。Gateway のフロントエンドでは `/IWFND/ERROR_LOG`、バックエンドでは `/IWBEP/ERROR_LOG` に該当する記録があるかを確認する。たとえばフロントエンドに同時刻・同一サービスの処理記録があれば、その要求が到達した地点が一つ定まる。認証の段階で拒否された要求は Gateway ログに現れないこともある。FB03 の成功は、09:14 の GUI 経路とその利用者による一件の照会を裏付ける。#link("https://help.sap.com/docs/service-asset-manager/sap-service-and-asset-manager-installation-guide/sap-gateway-error-logs")[SAP Help · SAP Gateway Error Logs]

#note(
  [実習],
  [ERP Lab の業務端末で `FB03` を開き、同じ伝票のヘッダと元帳行を `SE16H` の BKPF と ACDOCA で照合せよ。ここで動くのはブラウザ内の Rust と SQLite である。ICM や Gateway ログを調べる課題は SAP 実機での観察に属する。#link("https://niikei.github.io/erp-lab/code-desk/")[コード当番で練習する]],
)

#pagebreak()
== 利用者 PC からクラウドと社内 DB へ <hybrid-landscape>

経理担当はブラウザで伝票を開き、運用担当はサポート案件を開く。図19.2はこの二人を別々の端末から出発させた配置例である。左には SAP Business Technology Platform（SAP BTP）の Cloud Foundry 環境に置いた拡張アプリがある。右には企業の認証基盤と、SAP の顧客向けポータルがある。

#image(
  "figures/sap-hybrid-landscape.svg",
  width: 100%,
  alt: "BTP 上のアプリから社内の Cloud Connector、Web Dispatcher、ABAP、HANA へ流れる照会と、CIS・Entra ID との認証連携、運用担当から SAP for Me への接続。",
)
*図 19.2　ハイブリッド構成の配置例.*　実線は要求の向き、破線は認証の委任・信頼関係を表す。破線にはブラウザを介するリダイレクトや応答をまとめた。枠は役割を示し、同じ枠に属するサービスも別ホストに置ける。

Cloud Connector は社内から BTP への TLS トンネルを確立する。BTP のアプリは Destination service から接続情報を得て、Connectivity service を介して社内向けの業務要求を送る。この例では、許可した宛先である SAP Web Dispatcher が HTTPS 要求を AS ABAP の ICM に配る。ABAP Dispatcher が Work Process を割り当て、その中で Internet Communication Framework（ICF）と業務ハンドラが要求を処理する。#link("https://help.sap.com/docs/connectivity/sap-btp-connectivity-cf/cloud-connector-faq")[SAP · Cloud Connector] ／ #link("https://help.sap.com/docs/ABAP_PLATFORM_NEW/bd78479f4da741a59f5e2a418bd37908/5a915311b729421089f7706f9ee6771e.html")[ICM と Web Dispatcher]

#pagebreak()
== サインイン、伝票権限、サポートを切り分ける

*企業の利用者を認証する.*　図19.2では SAP Authorization and Trust Management service（XSUAA）が SAP Cloud Identity Services（CIS）の Identity Authentication を信頼する。例として BTP 側との信頼には OpenID Connect を使い、Identity Authentication は SAML 2.0 で企業の Identity Provider（IdP）である Microsoft Entra ID に認証を委任する。サインインした人の識別と、どの会社の伝票を照会できるかの判定は、それぞれのシステムで観測する。#link("https://help.sap.com/docs/BTP/65de2977205c403bbc107264b8eccf4b/161f8f0cfac64c4fa2d973bc5f08a894.html")[SAP · Trust and Federation] ／ #link("https://learn.microsoft.com/en-us/entra/identity/saas-apps/sap-hana-cloud-platform-identity-authentication-tutorial")[Microsoft · Entra ID と SAP Cloud Identity Services]

*社内の利用者に対応付ける.*　HTTPS で principal propagation（利用者 ID の伝播）を構成した例では、Cloud Connector が短命の X.509 証明書で利用者を伝える。中継する Web Dispatcher の証明書転送と信頼関係を構成し、ABAP 側で証明書の利用者を業務ユーザーに対応付ける。経理担当が BTP に入れても一社の伝票だけを読めないなら、実際に対応付いた ABAP ユーザー、会社コード、要求した操作を照合する。#link("https://help.sap.com/docs/connectivity/sap-btp-connectivity-cf/configure-principal-propagation-for-https")[SAP · Identity Propagation for HTTPS]

*運用担当がサポート状況を調べる.*　SAP for Me は顧客向けポータルである。Systems ＆ Provisioning で対象システムを確認し、Services ＆ Support のケース一覧で該当案件を選ぶ。表示や操作の範囲は顧客アカウントの S-user に付与された権限による。たとえば問い合わせ「対応が必要なケースはどれか」には SAP for Me の Joule がケース状況の把握や該当画面への移動を支援する。回答を引き継ぐときはケース番号と最新ステータスを控える。#link("https://support.sap.com/content/s4m/help/support/overview.html")[SAP for Me · Services ＆ Support] ／ #link("https://support.sap.com/content/s4m/help/access.html")[Access and Authorizations] ／ #link("https://support.sap.com/content/s4m/help/joule-ai.html")[Joule AI Assistant]

*経理担当が Joule で伝票を読む.*　別の製品構成として、SAP S/4HANA Cloud Private Edition 向けに Joule を有効化した環境を考える。Manage Journal Entries の利用可否は導入先のリリースと更新レベルで確かめる。SAP は前提の業務ロールに `SAP_BR_GL_ACCOUNTANT` を挙げる。「この会計伝票を元帳ビューで表示して」と依頼し、返された会社コード、年度、伝票番号を控えて照会元と突き合わせる。先のケース番号とここで得る FI 伝票番号は、それぞれ異なる記録を識別する。#link("https://help.sap.com/docs/joule/capabilities-guide/manage-journal-entries")[SAP · Joule Capabilities, Manage Journal Entries] ／ #link("https://help.sap.com/docs/joule/integrating-joule-with-sap/62eb6cd1e5db42a2b987b0077ecfadac.html")[Release-Specific Capabilities]

#note(
  [問],
  [伝票の照会には成功し、SAP for Me で他の担当者のケースを開くと権限不足と表示された。まず確認するのは、会社コードへの表示権限か、顧客のサポートユーザーに付与された権限か。後者である。調べる権限は、エラーを返したサービスと操作から決める。],
)
