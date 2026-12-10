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
