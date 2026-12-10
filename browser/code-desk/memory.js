// Look up the answer itself so recognition and recall share the same note.
const fiDatesSource =
	"https://help.sap.com/saphelp_snc70/helpdata/DE/8b/02f93abb013b0de10000000a114084/content.htm";
const invoiceFieldsSource =
	"https://help.sap.com/docs/SAP_ERP/3eb91abaa20c4dc696ab706d9d50cb74/12d7bac8a70544929000892c02acd063.html?locale=de-DE";
const postingDateNote = {
	cue: "請求書に「3月31日」、帳簿に「4月1日」とあれば、帳簿に載せた4月1日が Posting Date。BU を Buchung（記帳）に結び付ける。",
	label: "ドイツ語の項目名",
	name: "Buchungsdatum",
	source: fiDatesSource,
};
const documentDateNote = {
	cue: "請求書を手に取り、紙に印字された日付を見る。それが Document Date。Beleg（証憑）の日付と覚える。",
	label: "ドイツ語の項目名",
	name: "Belegdatum",
	source: fiDatesSource,
};
const companyCodeNote = {
	cue: "同じ伝票番号を二社で使っていたら、「どの会社の帳簿？」と聞く。その答えが Company Code。",
	label: "ドイツ語の項目名",
	name: "Buchungskreis",
	source: invoiceFieldsSource,
};
const dispatcherNote = {
	cue: "配る相手を思い浮かべる。Web Dispatcher はサーバーを選び、ABAP Dispatcher はそのサーバーの中で Work Process を選ぶ。",
	label: "ABAP の名称の由来",
	name: "当初は Allgemeiner Berichtsaufbereitungsprozessor（汎用帳票作成プロセッサ）。現在の名称は Advanced Business Application Programming。",
	source: "https://help.sap.com/docs/SUPPORT_CONTENT/abapfaq/3353523514.html",
};
const grirNote = {
	cue: "倉庫に届くのが Goods、経理に届くのが Invoice。二つの受け取りに共通する Receipt の R を付けると GR と IR になる。",
	label: "略称",
	name: "GR = Goods Receipt ／ IR = Invoice Receipt",
	source:
		"https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/af9ef57f504840d2b81be8667206d485/825eb6531de6b64ce10000000a174cb4.html",
};
const purchasingHeaderSource =
	"https://help.sap.com/saphelp_snc70/helpdata/DE/1d/f4383fdb800804e10000000a114084/content.htm";
const purchasingItemSource =
	"https://help.sap.com/docs/BI_CONTENT_757/45e4eda3753c458ead20c81f77c55921/e2487053bbe77c1ee10000000a174cb4.html?locale=de-DE";
const fiItemsSource =
	"https://help.sap.com/saphelp_snc70/helpdata/DE/f2/f7e93a4295ac61e10000000a114084/content.htm";
const lineItemSource =
	"https://help.sap.com/docs/SUPPORT_CONTENT/fiaccounting/3361880329.html";
const systemMonitorSource =
	"https://help.sap.com/docs/SUPPORT_CONTENT/basis/3354611686.html";
const purchaseOrderSource =
	"https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/af9ef57f504840d2b81be8667206d485/28f492016a52485784d85b7a31f7542d.html";
const memoryNotes = {
	CO03: {
		cue: "CO01〜CO03 の 03 は「照会」。何を照会するのかは先頭に戻る。工場の生産指図なら CO01 で作成、CO02 で変更、CO03 で照会。経理の会計伝票を照会する組は FB03。",
		source: "https://help.sap.com/docs/SUPPORT_CONTENT/prodord/3138697900.html",
	},
	FBL3N: {
		cue: "FBL の L を Line Items（明細）に結び付け、真ん中の数字で勘定を選ぶ。1・3・5 の中央に総勘定元帳を置く。仕入先は FBL1N、G/L は FBL3N、得意先は FBL5N。",
		source: lineItemSource,
	},
	FBL5N: {
		cue: "1・3・5 を「仕入先・G/L・得意先」の順に指で数える。得意先から未入金の問い合わせなら最後の 5。FBL と N の間に入れて FBL5N。",
		source: lineItemSource,
	},
	MIRO: {
		cue: "倉庫に Goods が届いたら MI「G」O、経理に Invoice が届いたら MI「R」O。後者の IR を Invoice Receipt（請求書受領）に結び付けると、MIRO を打ち直せる。",
	},
	MR11: {
		cue: "入庫と請求の差が残り、GR/IR 勘定の整備が必要になったら MR11。整備を行う方は 11 で終わる。後日「その整備伝票を見せて」と言われたら SHOW を足す。",
	},
	MR11SHOW: {
		cue: "末尾の SHOW が「整備伝票を見せて」の目印。MR11 で整備した結果を MR11SHOW で開く。この画面から取消も扱う。",
	},
	F111: {
		cue: "支払実行の前に Payment Request（支払依頼）があるかを見る。通常の自動支払 F110 の隣に、依頼を処理する F111 を置いて覚える。",
	},
	SM36: {
		cue: "夜に予約する SM36 と、翌朝結果を読む SM37 を時間の順に並べる。『毎晩何時に何を動かす？』に答える段階は SM36。",
		source: systemMonitorSource,
	},
	SM37: {
		cue: "SM36 で予定を組んだ翌朝、番号を一つ進めて SM37 を開く。『昨晩のジョブはどのステップで止まった？』には、その実行の Job Log を読む。",
		source: systemMonitorSource,
	},
	SM50: {
		cue: "『この一台で、いま何が走っている？』なら SM50 の Work Process 一覧。隣の SM51 はサーバー名の一覧。行に並ぶものを思い浮かべる。",
		source: systemMonitorSource,
	},
	SM51: {
		cue: "SM50 の行には作業中のプロセス、番号を一つ進めた SM51 の行には稼働インスタンスが並ぶ。『どのサーバーがいる？』で 51 を選ぶ。",
		source: systemMonitorSource,
	},
	SM66: {
		cue: "6 が二つ並ぶ 66 から複数のインスタンスを連想する。SM50 で一台の処理を見て、『ほかのサーバーも含めて』と言われたら SM66。",
		source: systemMonitorSource,
	},
	SP01: {
		cue: "SP を Spool（印刷待ちの出力）に結び付ける。『この帳票はどこで止まった？』は依頼をたどる SP01。プリンターの管理設定なら SPAD。",
	},
	SU53: {
		cue: "権限エラーを見た直後に打つ番号を『失敗したら 53』と覚える。SU53 で失敗した検査を読み、利用者の権限バッファの中身が必要なら SU56 を開く。",
		source:
			"https://help.sap.com/docs/ABAP_PLATFORM_BW4HANA/0120a9e442b44ad9925841dde3bc521f/475ea9e95c4c413d8dfd7a01e66f4d1b.html",
	},
	"/IWFND/ERROR_LOG": {
		cue: "末尾はどちらも ERROR_LOG。Gateway の入口なら FND を Foundation と結ぶ。バックエンド側なら BE を目印に /IWBEP/ERROR_LOG。どちらで失敗した要求かを先に考える。",
		source:
			"https://help.sap.com/docs/ABAP_PLATFORM_NEW/68bf513362174d54b58cddec28794093/052ffe50645c741ae10000000a423f68.html",
	},
	SE09: {
		cue: "引っ越しにたとえると、変更を依頼とタスクにまとめて送り出すのが Transport Organizer。入口は隣り合う SE09 と SE10。届け先の取込キューを見る段階で STMS に移る。",
	},
	STMS: {
		cue: "後ろの T・M・S は英語名 Transport Management System と並べて覚える。届け先で『依頼は取込待ち？ 取込済み？』と聞かれたら STMS を開く。",
	},
	BSEG: {
		cue: "SEG を Segment と読んで、伝票を一行ずつに分ける。入力ビューで借方の行と貸方の行を追うなら BSEG。日付を伝票全体で一度だけ読むなら BKPF。",
	},
	ACDOCA: {
		cue: "中央の DOC は Document、末尾の A は Actual（実績）に結び付ける。元帳に転記された実績明細は ACDOCA。計画明細の ACDOCP と末尾を見比べる。",
		source:
			"https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/4ebf1502064b406c964b0911adfb3f01/6817703d2d4241f98e078b0bec858079.html",
	},
	EKKO: {
		cue: "末尾の KO を Kopf（頭）に結び付ける。発注書の上部には仕入先が一つ、その下に品目が何行も並ぶ。上部は EKKO、各行は EKPO。",
		label: "SAP のドイツ語表記",
		name: "Einkaufsbelegkopf",
		source: purchasingHeaderSource,
	},
	EKPO: {
		cue: "末尾の PO はドイツ語名 Einkaufsbelegposition の最後の語の出だし。発注書の10行目を指で押さえたら EKPO。書類全体に共通する仕入先は EKKO に戻って読む。",
		source: purchasingItemSource,
	},
	EKBE: {
		cue: "発注した時点の明細は EKPO。後から入庫や請求が届くたびに伸びる履歴が EKBE。末尾の BE を Bestellentwicklung（発注履歴）の出だしに結び付ける。",
		source: purchasingItemSource,
	},
	WERKS: {
		cue: "WERKS の中に Werk（工場・プラント）が見える。『どの工場に車輪が届く？』なら WERKS。その工場のどの保管場所かまで聞かれたら LGORT。",
		source: purchasingItemSource,
	},
	LGORT: {
		cue: "LGORT に残る ORT は場所の手掛かり。Lagerort（保管場所）を思い出す。工場の門までは WERKS、門の内側で在庫をどこに分けるかが LGORT。",
		source: purchasingItemSource,
	},
	LIFNR: {
		cue: "LIF は Lieferant（仕入先）、NR は Nummer（番号）に結び付ける。同じ発注の『誰から買う？』は LIFNR、『何を買う？』は MATNR。",
		source: purchasingHeaderSource,
	},
	WAERS: {
		cue: "ドイツ語の Währung は通貨。Ä を AE と書くと WAE が見える。発注書の『100 EUR』で EUR を決めるヘッダ項目が WAERS。",
		source: purchasingHeaderSource,
	},
	KOART: {
		cue: "ART を見たら『何の種類？』と問う。Kontoart は勘定の種類。この明細の相手が得意先か仕入先かを読むのは KOART。伝票全体の種類は BLART。",
		source: fiItemsSource,
	},
	DMBTR: {
		cue: "BTR を Betrag（金額）に結び付ける。外貨請求を開いたら、伝票通貨の額は WRBTR、自社の帳簿にいくらと記録したかは DMBTR、と二つを並べる。",
		source:
			"https://help.sap.com/docs/SUPPORT_CONTENT/fiaccounting/3361880798.html",
	},
	SAP_BR_GL_ACCOUNTANT: {
		cue: "アンダースコアで区切る。BR は Business Role、GL は General Ledger、ACCOUNTANT は会計担当者。買掛の AP、売掛の AR と並べ、元帳を見る人には GL を選ぶ。",
	},
	FB03: {
		title: "FB ｜ 03 の覚え方",
		cue: "FB を見たら、Financial Accounting（財務会計）の F と Beleg（伝票）の B を思い浮かべる。ここで照会する Document は、帳簿に転記した会計伝票。",
		label: "同じ会計伝票に対する三つの操作",
		name: "FB01 は Post（転記）、FB02 は Change（変更）、FB03 は Display（照会）。",
		source:
			"https://help.sap.com/doc/69dd0f1ef0034261ab6e617e0b2beb21/1909.latest/en-US/MigrationObjects_OP_EN.pdf#page=122",
	},
	MATNR: {
		cue: "MAT を品目、NR を Nummer（番号）に結び付ける。どの品目かを問われたら MATNR を見る。",
		label: "ドイツ語の項目名",
		name: "Materialnummer",
		source:
			"https://help.sap.com/docs/BI_CONTENT_757/45e4eda3753c458ead20c81f77c55921/03497053bbe77c1ee10000000a174cb4.html?locale=de-DE",
	},
	BUDAT: postingDateNote,
	"posting-date": postingDateNote,
	BLDAT: documentDateNote,
	"document-date": documentDateNote,
	BUKRS: companyCodeNote,
	"company-code": companyCodeNote,
	GJAHR: {
		cue: "Jahr はドイツ語で「年」。伝票番号が翌年度に再び現れたら、GJAHR を見る。",
		label: "ドイツ語の項目名",
		name: "Geschäftsjahr",
		source: invoiceFieldsSource,
	},
	BELNR: {
		cue: "ドイツ語の Beleg は伝票、Nummer は番号。BEL と NR を見たら「どの伝票？」と読む。",
		label: "ドイツ語の項目名",
		name: "Belegnummer",
		source:
			"https://help.sap.com/saphelp_ewm900/helpdata/de/af/16533bbb15b762e10000000a114084/content.htm",
	},
	BKPF: {
		cue: "Kopf はドイツ語で「頭」。伝票の先頭に一度だけ書く日付や伝票タイプを、ヘッダの BKPF に結び付ける。",
		label: "SAP のドイツ語表記",
		name: "Buchhaltungsbelegkopf（会計伝票ヘッダ）",
		source:
			"https://help.sap.com/doc/b870b6ebcd2e4b5890f16f4b06827064/1709%20002/de-DE/WN_OP1709_FPS02_DE.pdf#page=110",
	},
	AUGDT: {
		cue: "AUG は Ausgleich（消込）に結び付ける。消込について「いつ？」と聞かれたら日付の DT。「どの伝票で？」なら AUGBL。",
		source: fiItemsSource,
	},
	AUGBL: {
		cue: "AUG で Ausgleich（消込）、BL で Beleg（伝票）を思い出す。日付の AUGDT と、伝票を指す AUGBL を一組で覚える。",
		source: fiItemsSource,
	},
	BUZEI: {
		cue: "ZEI を Zeile（行）に結び付ける。「どの伝票？」なら BELNR。「その伝票の何行目？」なら BUZEI。",
	},
	BLART: {
		cue: "ドイツ語の Belegart は伝票の種類。BL を Beleg、ART を種類に結ぶ。伝票を一枚丸ごと分類するのが BLART、各行に指定する転記キーは BSCHL。",
		source: fiItemsSource,
	},
	BSCHL: {
		cue: "Buchungsschlüssel は転記キー。BSCHL の SCHL をドイツ語名の後半に結び付け、一行に指を置いて「借方か貸方か」と問う。そこで見るキーが Posting Key。",
		source: fiItemsSource,
	},
	EBELN: {
		cue: "最後の N を Nummer（番号）に結び付ける。発注書一枚には共通の番号が一つ。車輪の行もサドルの行も同じ EBELN を持つ。",
		source: purchasingHeaderSource,
	},
	EBELP: {
		cue: "末尾の P は、購買伝票明細を指す Einkaufsbelegposition の後半と一緒に覚える。発注書を上から読み、10行目と20行目を区別するのが EBELP。発注書そのものは EBELN で探す。",
		source: purchasingItemSource,
	},
	EKGRP: { cue: "GRP を Group に結び付け、「誰が購買を担当する？」と読む。" },
	EKORG: {
		cue: "ORG を Organization に結び付け、「どの購買組織が条件を取り決める？」と読む。",
	},
	MENGE: {
		cue: "ドイツ語の Menge は数量。「12 箱」なら、12 が MENGE、箱が MEINS。数字と単位を並べて覚える。",
		source: purchasingItemSource,
	},
	MEINS: {
		cue: "Bestellmengeneinheit は発注数量の単位。「12 箱」の数字を隠すと「箱」が残る。この単位が MEINS。",
		source: purchasingItemSource,
	},
	ME21N: {
		cue: "ME2 と末尾の N を残し、間の一桁に指を置く。発注書を初めて作るなら 1 で ME21N。すでにある発注書なら 2 で変更、3 で照会。",
		source: purchaseOrderSource,
	},
	ME23N: {
		cue: "ME2 と N の間を「1 作る・2 直す・3 見る」と読む。発注先や入庫履歴を見たい日は 3 を選んで ME23N。自社の仕訳を見る日は FB03。",
		source: purchaseOrderSource,
	},
	F0708: {
		cue: "F0707A の勘定別残高から一つ進めて「08 は財務諸表」と覚える。一つの勘定残高を聞かれたら 07A、貸借対照表全体を見せるなら 08。",
	},
	F0711: {
		cue: "末尾の 11 と 12 を一組にする。得意先から受け取る側を先に置き、11 が Customer、12 が Supplier。得意先に「未回収の請求は？」と聞かれたら F0711。",
		source:
			"https://help.sap.com/docs/SAP_S4HANA_CLOUD/031c345485b84c8c94265be9ef61d3a8/656fa2cdaaa9480b83d8bda9e9a57fe1.html",
	},
	F0712: {
		cue: "F0711・F0712 を Customer・Supplier の順に並べる。「仕入先にまだいくら払う？」なら後ろの 12。見たいのは支払の実行結果より先にある請求の明細。",
		source:
			"https://help.sap.com/docs/SAP_S4HANA_CLOUD/031c345485b84c8c94265be9ef61d3a8/656fa2cdaaa9480b83d8bda9e9a57fe1.html",
	},
	F0717A: {
		cue: "17A と 18 で仕訳帳の二つの仕事を分ける。すでに伝票番号があり仕訳を開くのは Manage の 17A。白紙から仕訳を転記する方は Post の 18。",
	},
	F0718: {
		cue: "仕訳帳の「開いて調べる」タイルに 17A、「新しい一件を転記する」タイルに 18 と書いて覚える。借方・貸方をこれから入力するなら F0718。",
	},
	F0770: {
		cue: "F0770 と F0773 の末尾を比べる。支払提案を作り、自動支払を動かす方を 70、届いた入金を得意先の請求に充てる方を 73 と組にする。",
	},
	F0773: {
		cue: "「振り込まれてきた。どの請求に充てる？」が Incoming の 73。資金が出ていく側の消込は F1367。口座に向かう矢印を見てから番号を選ぶ。",
	},
	F0843: {
		cue: "車輪と納品書を受け取った場面に「入庫 F0843」と札を付ける。発注番号から注文内容だけを読む ME23N と違い、ここでは受け取った数量を記録する。",
	},
	F1367: {
		cue: "支払と請求を線で結ぶ操作が Clear。支払を帳簿に起こす Post は F1612、転記した支払を請求と結ぶ Clear は F1367。Outgoing だけでは二つに絞れない。",
	},
	F1564: {
		cue: "銀行から届いた明細表を一冊開く場面に 1564、その中で処理の止まった一行を直す場面に 1520。共通の F15 に続けて、明細表なら 64 を打つ。",
	},
	F1612: {
		cue: "仕入先への支払を「いま帳簿に載せる」場面は Post Outgoing Payments の 1612。その支払と請求の対応を後から確定するなら Clear の 1367。",
	},
	F1680: {
		cue: "F16 で始まる二つを机の受信箱に貼る。銀行から届いたファイルの取込結果は 80、仕入先の前払依頼は 88。ファイル名や取込件数を渡されたら F1680。",
	},
	F1688: {
		cue: "末尾がそろう 88 を仕入先の「前払依頼」の札にする。依頼額と期日なら F1688、実際に資金を出して支払を転記する段階は F1612。",
	},
	F1914: {
		cue: "F19 のあとに二つのジョブを並べる。14 は固定資産の減価償却、27 は総勘定元帳のジョブ。機械の償却を月末に実行するなら F1914。",
	},
	F1927: {
		cue: "F19 のジョブを担当で引き分ける。経理が外貨建明細を期末評価する日は総勘定元帳の 27。資産担当が減価償却を走らせる日は固定資産の 14。",
	},
	F2223: {
		cue: "22・23 と続けて書き、「いったん結んだ請求と入金の線をほどく」と覚える。入金は正しく、充当先だけが違ったときに探す動詞が Reset。",
	},
	F2293: {
		cue: "F22 の二つの番号を、開け直したいものに割り当てる。消込済みの明細なら 23、転記できる会計期間なら 93。『先月に転記できない』は F2293。",
	},
	F2435: {
		cue: "督促状を出す前の候補リストに「24・35」と書いて覚える。未回収請求を単に見る F0711 から、どの請求を督促するかという Proposal に進む場面。",
	},
	F2918: {
		cue: "財務諸表を木として描く。勘定をどの枝に置くかを整える道具に 2918、できた木に金額を載せて読む帳票に 0708 と書く。階層の変更は F2918。",
	},
	F3303: {
		cue: "33 に続く 03 を「差を見つける」側として覚える。入庫と請求を発注明細ごとに見比べるのが F3303、差を調べて GR/IR 勘定を整備する操作は MR11。",
	},
	F3338A: {
		cue: "配賦の三枚の札を「設計 3338A → 実行 3548 → 結果 4363」と並べる。どこからどこへ配るか、配賦基準を決める段階は先頭の F3338A。",
	},
	F3425A: {
		cue: "機械一台の資産カードに「34・25・A」と書き、最後の A から Asset を連想する。帳簿価額を開く F3425A と、償却ジョブを計画する F1914 を組にする。",
	},
	F3473: {
		cue: "移行リストを手にしたら「34・73 で予行演習」と覚える。旧システムのデータを移す前に、値の対応付けやシミュレーションを確かめるのが Migration Cockpit。",
	},
	F3498: {
		cue: "工場の月末、組立途中の製品に「仕掛 34・98」の札を置く。見たいのが生産指図の仕掛額なら F3498、指図の品目や数量なら CO03。",
	},
	F3548: {
		cue: "「3338A で配り方を決める → 3548 で走らせる → 4363 で結果を読む」。試算でも本実行でも、サイクルを動かす日の真ん中の札が F3548。",
	},
	F4363: {
		cue: "配賦の後で「結局、どこがいくら受けた？」と聞かれたら最後の札 4363。実行ボタンを押す 3548 と並べ、送信元・受信先をたどる画面に Results を結ぶ。",
	},
	F6782: {
		cue: "自動支払の実行画面に F0770、そこで外れた請求の理由を読むログに F6782 と付箋を貼る。実行日は同じでも「なぜ支払われなかった？」で後者を開く。",
	},
	W0161: {
		cue: "まず先頭の W に注目する。F0708 と W0161 はどちらも財務諸表を読める。この二択で、元帳や年度などの軸を切り替える Multidimensional の方は W。",
	},
	F3266A: {
		cue: "F32 の二つを「器と移動」で覚える。どの口座を親子にするか、プールという器を決めるのが 66A。そのプールで振替案を扱うのが 65。",
		source:
			"https://help.sap.com/docs/s4hana-cloud-best-practices/intercompany-process-for-cash-concentration-2u8-de/manage-cash-pools-version2",
	},
	F3265: {
		cue: "65 と 66A では、業務の順と番号の順が逆になる。まず 66A で口座をプールにまとめ、その口座間で資金を集める日に 65 を開く。",
		source:
			"https://help.sap.com/docs/s4hana-cloud-best-practices/intercompany-process-for-cash-concentration-2u8-de/manage-cash-pools-version2",
	},
	F1520: {
		cue: "F15 で始まる明細表の二つ。明細表全体を読むのは 64、未処理の一行に戻ってやり直す Reprocess は 20。「この一行が止まった」なら F1520。",
	},
	F0691: {
		cue: "「口座 A から口座 B に移す」振替依頼の控えに 06・91 と書く。自分で一件の振替を依頼する F0691 と、プールの資金集中を扱う F3265 を並べて覚える。",
	},
	F2547A: {
		cue: "仕訳の申請書に三つの宛名を書く。申請者の控えは 2547A、審査者の受信箱は 2728、送信箱は 2729。差戻しを受けて書き直す人なら F2547A。",
	},
	F2728: {
		cue: "審査担当の二つの箱に順番に番号を振る。先に届く Inbox が 28、処理後の Outbox が 29。いま承認を求められた仕訳は F2728 を開く。",
	},
	F2729: {
		cue: "F2728 に届いた申請を処理して、次の箱 F2729 で結果を見直す。「これから審査」は 28、「自分がどう処理したか」は 29。",
	},
	F5941: {
		cue: "社内銀行の金利契約に「59・41」と書く。親口座と子口座を結ぶのは F3266A、利率や適用期間を決める Conditions は F5941。",
	},
	F6388: {
		cue: "口座の日末点検表に 63・88 と記す。明細が届いたか、銀行残高と帳簿が合うかを横断して見る Monitor は F6388。一冊の明細表を開くなら F1564。",
	},
	F0707A: {
		cue: "07 が二度続き、最後に A。A を Account の手掛かりにして、一勘定の期間残高なら F0707A。残高を束ねた貸借対照表や損益計算書は隣の F0708。",
	},
	F2217: {
		cue: "元帳の照会を「合計 0707A・内訳 2217」と対で覚える。残高の中にどの仕訳行が含まれたかをたどる Line Items が F2217。",
	},
	F1240: {
		cue: "業務ジョブの受付に「12・40」の番号札を置く。テンプレートから業務ジョブを計画してログを読む Fiori アプリは F1240。SAP GUI のジョブ一覧なら SM37。",
	},
	F2332: {
		cue: "23 を書き、折り返して 32。資金の流入と流出を見渡す Cash Flow Analyzer にこの対を結ぶ。集計の根拠を一件ずつ追うアプリは F0735。",
	},
	F0735: {
		cue: "資金の見通しを読む F2332 と、その元になった資金明細を開く F0735 を一組にする。「この一件はどこから来た？」なら明細の 07・35。",
	},
	F5175: {
		cue: "口座の残高履歴に「51・75」と書く。特定口座の日末残高を読むのが F5175。複数口座やプールを短期の資金ポジションとして見るなら F5380。",
	},
	F5380: {
		cue: "F53 の残り二桁を「80 で見る、99 で決める」と覚える。今日の短期資金を見るなら 80、何日先まで表示するかなどのプロファイルを定めるなら 99。",
	},
	F5399: {
		cue: "末尾 99 を、短期資金を見る窓の「設定」に割り当てる。F5399 で対象期間や階層を定め、そのプロファイルを使って金額を照会する方が F5380。",
	},
	"accounts-payable": {
		cue: "Pay は支払う。仕入先から請求書を受け取ったら、自社がこれから支払う側なので Payable。",
	},
	"accounts-receivable": {
		cue: "Receive は受け取る。得意先へ請求書を送ったら、自社がこれから代金を受け取る側なので Receivable。",
	},
	"open-item": {
		cue: "請求と入金を組にして袋を閉じる、と想像する。まだ組が決まらず開いている明細が Open Item。",
	},
	"goods-receipt": grirNote,
	"invoice-receipt": grirNote,
	"gr-ir-clearing-account": grirNote,
	"abap-dispatcher": dispatcherNote,
	"sap-web-dispatcher": {
		cue: "ブラウザからの要求をどのサーバーへ配るか。Web の入口に立つ案内係を思い浮かべる。",
	},
	"cloud-connector": {
		cue: "トンネルを開けるのは社内側。その後、クラウドからの照会がそのトンネルを通って工場へ届く。",
	},
	"support-case-number": {
		cue: "SAP に問い合わせた件を引き継ぐなら、同じ会話を開ける Case Number。取引の証憑を引き継ぐときは伝票番号。",
	},
	"destination-service": {
		cue: "宛先を調べるのが Destination。そこへ通信を通す段階で Connectivity が登場する。",
	},
};
function memoryFor(card) {
	const code = card.fullCode || card.answer;
	const field = card.fullCode?.split("-")[1];
	const termKey = card.article?.startsWith("glossary-")
		? card.article.slice("glossary-".length)
		: undefined;
	return memoryNotes[field] || memoryNotes[code] || memoryNotes[termKey];
}
