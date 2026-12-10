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
const memoryNotes = {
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
		cue: "消込について「いつ？」と聞かれたら日付の DT。「どの伝票で？」なら AUGBL。",
	},
	AUGBL: {
		cue: "消込の証拠を開きたいときは番号が要る。日付の AUGDT と、伝票を指す AUGBL を一組で覚える。",
	},
	BUZEI: {
		cue: "「何枚目の伝票？」なら BELNR。「その伝票の何行目？」なら BUZEI。",
	},
	BLART: {
		cue: "一枚の伝票に一つのタイプ。明細ごとに変わる Posting Key と、設定する場所を思い描く。",
	},
	BSCHL: {
		cue: "一行に指を置いて「この行は借方か貸方か」と問う。そこで見るキーが Posting Key。",
	},
	EBELN: {
		cue: "発注書一枚には共通の番号が一つ。車輪の行もサドルの行も同じ EBELN を持つ。",
	},
	EBELP: {
		cue: "発注書を上から読み、10行目と20行目を区別するのが EBELP。発注書そのものは EBELN で探す。",
	},
	EKGRP: { cue: "GRP を Group に結び付け、「誰が購買を担当する？」と読む。" },
	EKORG: {
		cue: "ORG を Organization に結び付け、「どの購買組織が条件を取り決める？」と読む。",
	},
	MENGE: {
		cue: "「12 箱」なら、12 が MENGE、箱が MEINS。数字と単位を並べて覚える。",
	},
	MEINS: { cue: "「12 箱」の数字を隠すと「箱」が残る。この単位が MEINS。" },
	ME21N: {
		cue: "発注の三つを順に唱える。ME21N で作成、ME22N で変更、ME23N で照会。",
	},
	ME23N: {
		cue: "「作る・直す・見る」を ME21N・ME22N・ME23N の順に置く。発注書を見る日は三つ目。",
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
