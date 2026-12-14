// Each dispatch has a single answer and three alternatives for the buzzer.
const dispatchCards = [];
function card(desk, kind, question, answer, alternatives, explanation) {
	dispatchCards.push({
		desk,
		kind,
		question,
		answer,
		alternatives,
		explanation,
	});
}
card(
	"経理",
	"T-code",
	"経理から会計伝票の番号が届いた。SAP GUI の「伝票照会」を開け。",
	"FB03",
	["FB01", "FB08", "FBRA"],
	"FB03 は Display Document。会社コード・会計年度・伝票番号で対象を指定する。",
);
card(
	"経理",
	"Table",
	"転記日と伝票タイプを、会計伝票のヘッダから読みたい。どの表か。",
	"BKPF",
	["BSEG", "ACDOCA", "EKPO"],
	"BKPF は会計伝票ヘッダ。伝票全体に共通する属性を持つ。",
);
card(
	"経理",
	"Table",
	"元帳別に費用勘定を追う。Universal Journal の実績明細を持つ表はどれか。",
	"ACDOCA",
	["BKPF", "BSEG", "EKKO"],
	"ACDOCA の明細には元帳や勘定がある。集計前に対象元帳を決める。",
);
card(
	"経理",
	"T-code",
	"得意先から「この請求はまだ未決済？」と電話が来た。SAP GUI の得意先明細照会を開け。",
	"FBL5N",
	["FBL1N", "FBL3N", "FS10N"],
	"FBL5N は得意先明細照会。得意先と会社コードを指定し、基準日の未消込明細を読む。",
);
card(
	"経理",
	"Table",
	"BKPF のヘッダに対応する、従来の FI の入力ビューの会計伝票明細表はどれか。",
	"BSEG",
	["BKPF", "ACDOCA", "EKBE"],
	"BSEG は業務上の会計伝票明細を保持する。元帳別の Universal Journal 明細は ACDOCA で見る。",
);
card(
	"購買・製造",
	"T-code",
	"車輪を注文したときの発注書を、SAP GUI の「購買発注照会」で開け。",
	"ME23N",
	["ME21N", "ME22N", "MIGO"],
	"ME23N は発注の照会。明細を選ぶと発注履歴で後続の入庫や請求をたどれる。",
);
card(
	"購買・製造",
	"Table",
	"同じ発注書の車輪とサドルで、発注数量が違う。購買伝票の明細表はどれか。",
	"EKPO",
	["EKKO", "EKBE", "BKPF"],
	"EKPO の一行は購買伝票の一明細。発注番号と明細番号を組み合わせて読む。",
);
card(
	"購買・製造",
	"Table",
	"発注書全体の仕入先と購買組織を読みたい。購買伝票のヘッダ表はどれか。",
	"EKKO",
	["EKPO", "EKBE", "BSEG"],
	"EKKO は購買伝票ヘッダ。個々の材料や発注数量は EKPO の明細にある。",
);
card(
	"購買・製造",
	"Table",
	"発注明細を起点に、届いた車輪の入庫と仕入請求の履歴を読む。購買履歴の表はどれか。",
	"EKBE",
	["EKKO", "EKPO", "BKPF"],
	"EKBE は購買伝票履歴。発注明細に対して発生した後続伝票をたどる。",
);
card(
	"購買・製造",
	"T-code",
	"発注に対する仕入請求を受け取った。Logistics Invoice Verification（請求書照合）で請求書を入力する取引はどれか。",
	"MIRO",
	["MIGO", "ME23N", "MR11"],
	"MIRO は購買を参照する請求書入力。MIGO で行う物品移動と区別する。",
);
card(
	"BASIS",
	"T-code",
	"夜間ジョブが中断した。ジョブ名から実行を選び、ステップとジョブログを開け。",
	"SM37",
	["SM36", "SM50", "SP01"],
	"SM37 はジョブ監視。実行時刻とジョブ番号を照合して、該当する実行のログを読む。",
);
card(
	"BASIS",
	"T-code",
	"倉庫から「印刷物が届かない」と連絡が来た。スプール依頼と出力依頼を照会せよ。",
	"SP01",
	["SM37", "SPAD", "SM21"],
	"SP01 はスプール依頼と出力依頼の照会に使う。依頼が存在しても紙の受領は別途確認する。",
);
card(
	"BASIS",
	"T-code",
	"権限エラーの直後、本人の直近の失敗した権限チェックを表示したい。",
	"SU53",
	["SU56", "SU01", "SM50"],
	"SU53 で失敗した検査の対象と値を見る。SU56 は利用者の権限バッファの参照に使う。",
);
card(
	"BASIS",
	"T-code",
	"現在の ABAP インスタンスで、実行中のワークプロセスを一覧したい。",
	"SM50",
	["SM66", "SM37", "SM12"],
	"SM50 は対象インスタンスのプロセス概要。システム全体の概要は SM66 で見る。",
);
card(
	"BASIS",
	"T-code",
	"OData の明細取得でエラー。Gateway フロントエンドのエラーログを開け。",
	"/IWFND/ERROR_LOG",
	["/IWBEP/ERROR_LOG", "SM21", "ST22"],
	"フロントエンドでは /IWFND/ERROR_LOG、バックエンドでは /IWBEP/ERROR_LOG を要求時刻と照合する。",
);
card(
	"経理",
	"判断",
	"同じ金額の未消込請求が二件ある。振込をどちらに充てるか決める証憑は？",
	"請求番号入りの送金通知",
	["得意先の残高合計", "銀行の日末残高", "会社の勘定科目表"],
	"送金通知の請求番号と得意先を明細に突き合わせる。同額という条件だけでは請求を一件に絞れない。",
);
card(
	"経理",
	"判断",
	"支払担当から「支払案を作った」と連絡が来た。この時点で確認できることは？",
	"支払候補が選ばれた",
	[
		"銀行が送金を受け付けた",
		"取引先の口座に着金した",
		"預金勘定に引落が転記された",
	],
	"支払案、支払実行、銀行受付、着金にはそれぞれ別の記録がある。",
);
card(
	"経理",
	"判断",
	"前年と今年の伝票番号が同じだった。同一クライアントで FI 伝票を識別する組は？",
	"会社コード・会計年度・伝票番号",
	["会社コード・通貨・金額", "元帳・転記月・参照番号", "仕入先・金額・証憑日"],
	"伝票番号は会社コードと会計年度の範囲で解釈する。参照番号には取引先の番号なども入る。",
);
card(
	"購買・製造",
	"判断",
	"発注した車輪が一部届いた。購買担当が受入数量の根拠として開く伝票は？",
	"入庫時の品目伝票",
	["発注書のヘッダ", "仕入先への支払伝票", "生産指図の予定数量"],
	"品目伝票に実際の物品移動が残る。発注書は注文内容を示す。",
);
card(
	"購買・製造",
	"判断",
	"自転車は組立途中のまま月末を迎えた。途中までの製造原価に対応する用語は？",
	"Work in Process",
	["Finished Goods", "Trade Receivables", "Cost of Goods Sold"],
	"Work in Process（仕掛品）は製造途中の原価を表す。完成品とは完成の時点を境に区別する。",
);
card(
	"購買・製造",
	"判断",
	"車輪は届いたが仕入請求書は翌月になる。入庫と請求の時間差をつなぐ勘定は？",
	"GR/IR clearing account",
	["Bank account", "Trade receivables", "Sales revenue"],
	"GR/IR clearing account（入庫・請求仮勘定）には、入庫と請求の対応が付くまで差が残りうる。",
);
card(
	"BASIS",
	"判断",
	"SAP GUI がログオングループから接続先インスタンスを選ぶ。最初の問合せ先は？",
	"Message Server",
	["RFC Gateway", "SAP HANA tenant", "Spool Work Process"],
	"Message Server が接続先の選定に関わり、以後 GUI は選ばれたインスタンスと対話する。",
);
card(
	"BASIS",
	"判断",
	"SAPUI5 アプリからの HTTPS 要求を ABAP インスタンスの入口で受けるのは？",
	"Internet Communication Manager",
	["RFC Gateway", "Message Server", "SAP GUI for Windows"],
	"ICM が HTTP 通信を受け、ABAP 側で ICF や Gateway Foundation が後続の処理を行う。",
);
card(
	"BASIS",
	"判断",
	"スプールの出力依頼は完了。倉庫が紙を受け取ったことを確かめる証拠は？",
	"倉庫の受領記録",
	["ジョブの終了時刻", "スプール番号", "出力依頼の作成者"],
	"システムの出力処理の記録と、現場での受領は観察している出来事が異なる。",
);

// Short field labels are accepted alongside the longer SAP field descriptions.
const fieldGroups = [
	{
		table: "BKPF",
		title: "Accounting Document Header",
		desk: "経理",
		fields: [
			["BUDAT", "Posting Date", "転記日", "Posting Date in the Document"],
			[
				"BLDAT",
				"Document Date",
				"伝票日付",
				"Document Date in Document",
				"Document Date in the Document",
			],
			["BLART", "Document Type", "伝票タイプ"],
			["BUKRS", "Company Code", "会社コード"],
			["BELNR", "Accounting Document Number", "会計伝票番号"],
			["GJAHR", "Fiscal Year", "会計年度"],
		],
	},
	{
		table: "EKPO",
		title: "Purchasing Document Item",
		desk: "購買・製造",
		fields: [
			["MATNR", "Material Number", "品目番号"],
			["WERKS", "Plant", "プラント"],
			[
				"EBELP",
				"Item Number of Purchasing Document",
				"購買伝票の明細番号",
				"Purchase Order Item Number",
			],
			["EBELN", "Purchasing Document Number", "購買伝票番号"],
		],
	},
];
fieldGroups.push(
	{
		table: "ACDOCA",
		title: "Universal Journal Entry Line Items",
		desk: "経理",
		fields: [
			[
				"RACCT",
				"Account Number",
				"勘定番号",
				"G/L Account Number",
				"G/L Account",
			],
			["RBUKRS", "Company Code", "会社コード"],
			["RLDNR", "Ledger in General Ledger Accounting", "元帳", "Ledger"],
			["RCNTR", "Cost Center", "原価センタ", "Cost Centre"],
			["SCNTR", "Sender Cost Center", "送信側原価センタ", "Sender Cost Centre"],
		],
	},
	{
		table: "BSEG",
		title: "Accounting Document Segment",
		desk: "経理",
		fields: [
			["BSCHL", "Posting Key", "転記キー"],
			["KOART", "Account Type", "勘定タイプ"],
			["AUGDT", "Clearing Date", "消込日"],
			[
				"AUGBL",
				"Document Number of the Clearing Document",
				"消込伝票番号",
				"Clearing Document Number",
			],
			["DMBTR", "Amount in Local Currency", "国内通貨額"],
			[
				"BUZEI",
				"Number of Line Item Within Accounting Document",
				"会計伝票内の明細番号",
				"Line Item Number",
			],
		],
	},
	{
		table: "EKKO",
		title: "Purchasing Document Header",
		desk: "購買・製造",
		fields: [
			["EKGRP", "Purchasing Group", "購買グループ"],
			["EKORG", "Purchasing Organization", "購買組織"],
			[
				"LIFNR",
				"Supplier Account Number",
				"仕入先勘定番号",
				"Vendor Account Number",
				"Vendor's Account Number",
			],
			["WAERS", "Currency Key", "通貨コード", "Currency"],
			["BUKRS", "Company Code", "会社コード"],
		],
	},
);
fieldGroups[1].fields.push(
	["LGORT", "Storage Location", "保管場所"],
	["MENGE", "Purchase Order Quantity", "発注数量"],
	["MEINS", "Order Unit", "発注単位", "Purchase Order Unit of Measure"],
);
for (const { table, title, desk, fields } of fieldGroups) {
	for (const [code, name, ja, ...aliases] of fields) {
		const others = fields.filter(([field]) => field !== code);
		const fullCode = table + "-" + code;
		const explanation =
			table +
			" は " +
			title +
			"。その列 " +
			code +
			" は " +
			name +
			"（" +
			ja +
			"）";
		dispatchCards.push(
			{
				desk,
				kind: "English name",
				question: fullCode + " の右側「" + code + "」の英語の項目名は？",
				context: table + " · " + title,
				answer: name,
				alternatives: others.map((f) => f[1]),
				aliases,
				explanation,
				fullCode,
				tableCode: table,
			},
			{
				desk,
				kind: "Field",
				question: name + "（" + ja + "）を表す列名は？",
				context: table + " · " + title,
				answer: code,
				alternatives: others.map((f) => f[0]),
				aliases: [fullCode],
				explanation,
				fullCode,
				tableCode: table,
			},
		);
	}
}

const namedCodes = [
	[
		"経理",
		"Table",
		"ACDOCA",
		"Universal Journal Entry Line Items",
		"ユニバーサルジャーナル明細",
		"Universal Journal",
	],
	["経理", "Table", "BKPF", "Accounting Document Header", "会計伝票ヘッダ"],
	[
		"購買・製造",
		"Table",
		"EKKO",
		"Purchasing Document Header",
		"購買伝票ヘッダ",
	],
	[
		"購買・製造",
		"Table",
		"EKPO",
		"Purchasing Document Item",
		"購買伝票明細",
		"Purchasing Document Items",
	],
	[
		"経理",
		"Table",
		"BSEG",
		"Accounting Document Segment",
		"会計伝票明細",
		"Accounting Document Item",
		"Accounting Document Items",
	],
	["購買・製造", "T-code", "ME23N", "Display Purchase Order", "購買発注照会"],
	["購買・製造", "T-code", "CO03", "Display Production Order", "生産指図照会"],
	["経理", "T-code", "FB03", "Display Document", "会計伝票照会"],
	["購買・製造", "T-code", "ME21N", "Create Purchase Order", "購買発注登録"],
];
for (const [desk, type, code, name, japanese, ...aliases] of namedCodes) {
	dispatchCards.push({
		desk,
		kind: "English name",
		context: type,
		fullCode: code,
		question:
			code +
			(type === "Table"
				? " の英語のテーブル名は？"
				: " で開く機能の英語名は？"),
		answer: name,
		aliases,
		alternatives: namedCodes
			.filter((item) => item[1] === type && item[2] !== code)
			.map((item) => item[3]),
		explanation: code + "　" + name + "（" + japanese + "）",
	});
}

const tableFieldTag = "テーブルと列";
// These ID suffixes are retained for learners with existing attempt records.
const tableRecordKeys = {
	ACDOCA: "ACDOCA",
	EKKO: "EKKO-BUKRS",
	EKPO: "EKPO-MATNR",
	BKPF: "BKPF-BUDAT",
	BSEG: "BSEG-BSCHL",
};
const tableNames = namedCodes.filter((item) => item[1] === "Table");
for (const [desk, , table, title, japanese, ...aliases] of tableNames) {
	const others = tableNames.filter((item) => item[2] !== table);
	const shared = {
		desk,
		fullCode: table,
		context: tableFieldTag,
		explanation: table + "　" + title + "（" + japanese + "）。",
	};
	dispatchCards.push(
		{
			...shared,
			id: "table-name/" + tableRecordKeys[table],
			kind: "English name",
			question: table + " は何を扱うテーブル？ 英語名で答えてください。",
			answer: title,
			aliases,
			alternatives: others.map((item) => item[3]),
		},
		{
			...shared,
			id: "table-code/" + tableRecordKeys[table],
			kind: "Table",
			question: title + "（" + japanese + "）のテーブル名は？",
			answer: table,
			alternatives: others.map((item) => item[2]),
		},
	);
}
