// Same terms and evidence as the search edition, including on offline devices.
const quizTerms = new Map(quizReference.terms.map((t) => [t.key, t]));
const quizApps = new Map(
	quizReference.apps.map((a) => [a.key.toUpperCase(), a]),
);
const codeNotes = {
	BKPF: [
		"Accounting Document Header",
		"伝票全体に一つの転記日や伝票タイプを保持する。ヘッダを識別するには会社コード・年度・伝票番号をそろえる。",
		"company-code",
		"posting-date",
	],
	BSEG: [
		"Accounting Document Segment",
		"入力ビューの会計明細。取引先や消込情報を追うときはヘッダ番号に加えて明細を確かめる。",
		"line-item",
		"clearing-document",
	],
	ACDOCA: [
		"Universal Journal Entry Line Items",
		"元帳別に実績明細を記録する。残高を照合する前に元帳と通貨をそろえる。",
		"universal-journal",
		"ledger",
	],
	EKKO: [
		"Purchasing Document Header",
		"発注全体の仕入先や購買組織を保持する。一つのヘッダに複数の発注明細が対応する。",
		"purchase-order",
		"supplier",
	],
	EKPO: [
		"Purchasing Document Item",
		"発注明細ごとの品目・プラント・発注数量を保持する。発注番号と明細番号を組み合わせて読む。",
		"purchase-order",
		"plant",
	],
	EKBE: [
		"Purchasing Document History",
		"発注明細を起点に入庫や請求書受領の実績をたどる履歴。発注数量と実際の受入数量は異なりうる。",
		"purchase-order-history",
		"goods-receipt",
	],
	FB03: [
		"Display Document",
		"仕訳の借方と貸方を確かめるときは、FB03 に会社コード・会計年度・伝票番号を入れる。仕入先に何をいくつ発注したかを見るのは ME23N（Display Purchase Order）。",
		"journal-entry",
		"fiscal-year-variant",
	],
	FBL5N: [
		"Customer Line Item Display",
		"得意先の未消込・消込済明細を基準日で調べる。請求と入金の組は消込伝票に戻って確認する。",
		"customer",
		"open-item",
	],
	MIRO: [
		"Enter Incoming Invoice",
		"発注・入庫と仕入先の請求内容を照合し、請求を記録する。受け入れた数量の証憑は入庫時の品目伝票である。",
		"invoice-verification",
		"goods-receipt",
	],
	SU53: [
		"Display Authorization Data",
		"失敗直後の権限検査に現れたオブジェクトと項目値を照合する。SU56 では利用者の権限バッファを参照する。",
		"authorization-object",
		"user-authorization-buffer",
	],
	"/IWFND/ERROR_LOG": [
		"SAP Gateway Error Log",
		"フロントエンド側で要求の時刻とサービスを照合する。バックエンド側のログの入口は /IWBEP/ERROR_LOG。",
		"odata",
		"gateway-foundation",
	],
	CO03: [
		"Display Production Order",
		"生産指図に集まる製造対象、数量、ステータスを照会する。購買発注を読む取引は ME23N。",
		"production-order",
		"work-in-process",
	],
	ME21N: [
		"Create Purchase Order",
		"仕入先への発注を登録する。後から発注内容を表示する取引 ME23N と役割を区別する。",
		"purchase-order",
		"supplier",
	],
};
const platformTerms = [
	[
		"odata",
		"Open Data Protocol (OData)",
		"データを資源として公開し、HTTP 要求で照会・操作する規約。",
		"OData",
	],
	[
		"gateway-foundation",
		"SAP Gateway Foundation",
		"ABAP システムで OData サービスを提供するソフトウェア。RFC Gateway は RFC 通信を扱う。",
		"Gateway",
		"フロントエンド",
	],
	[
		"ui5",
		"SAPUI5",
		"ブラウザで画面を構成する SAP の JavaScript UI フレームワーク。",
		"SAPUI5",
	],
	[
		"message-server",
		"Message Server",
		"インスタンス間通信やログオングループの接続先選定を支えるサービス。",
		"ログオングループ",
		"Message Server",
	],
	[
		"sap-gui",
		"SAP GUI",
		"利用者が ABAP のダイアログ画面を操作するクライアント。",
		"SAP GUI",
	],
];
for (const [key, english, definition_ja, ...match] of platformTerms)
	quizTerms.set(key, { key, english, japanese: english, definition_ja, match });

for (const [code, [name, definition_ja]] of Object.entries(codeNotes)) {
	const key = "code/" + code;
	quizTerms.set(key, {
		key,
		english: name,
		japanese: code,
		definition_ja,
		match: [code],
	});
}
const fieldNotes = {
	BSCHL:
		"明細の借方・貸方や、転記できる勘定タイプを決める。伝票全体に設定する伝票タイプとは粒度が異なる。",
	KOART:
		"明細の勘定が得意先、仕入先、総勘定元帳などのどの区分に属するかを示す。",
	AUGDT:
		"未消込明細が消し込まれた日。現在は消込済みでも、その日より前の基準日には未消込のことがある。",
	AUGBL:
		"どの消込伝票で明細の対応が確定したかを示す番号。原請求の伝票番号と使い分ける。",
	DMBTR:
		"会社コードの国内通貨で記録する額。外貨建て請求の場合、伝票通貨の額と並べて読む。",
	BUZEI:
		"同じ会計伝票に属する複数の入力明細を区別する番号。ヘッダの識別子と合わせて参照する。",
	EKGRP:
		"日々の購買を担当する担当者またはチームの区分。購買条件の取り決めを担う購買組織とは役割が異なる。",
	EKORG:
		"購買条件の取り決めなどを担う組織。担当グループや納入先プラントと区別する。",
	LIFNR:
		"この発注の相手先となる仕入先の勘定を識別する。納入先のプラントは発注明細で確認する。",
	WAERS:
		"価格や金額の通貨を示す。通貨が異なる二通の発注書を比較する際に確認する。",
	LGORT:
		"一つのプラント内の在庫保管区分。保管場所を特定するときはプラントも合わせて読む。",
	MENGE:
		"この明細で注文した数量。発注数量の単位と、すでに入庫した実績数量を合わせて確かめる。",
	MEINS:
		"発注数量を個・箱・重量などのどの単位で表すかを示す。同じ数字でも単位が変われば物量は変わる。",
	BUDAT:
		"どの会計期間に取引を記帳するかを決める日。請求書に印字された日付は Document Date で、両者は月をまたぐこともある。",
	BLDAT:
		"請求書などの証憑に記載された日。帳簿に反映する期間を調べるときは Posting Date も確認する。",
	BLART:
		"伝票全体の種類を区分する。個々の明細の借貸・勘定タイプを制御する Posting Key と区別する。",
	BUKRS:
		"独立した外部報告用の会計帳簿を作る組織単位。別会社で同じ年度・伝票番号が使われることがある。",
	BELNR:
		"会社コード・年度と組み合わせて自社の会計伝票を特定する番号。取引先から届く参照番号は別項目に記録する。",
	GJAHR:
		"会計年度を指定する。同じ会社で伝票番号が翌年度に再使用される場合にも区別できる。",
	MATNR:
		"発注明細が対象とする品目の識別子。同じ品目を複数行で発注することもあり、行自体の識別には明細番号を使う。",
	WERKS:
		"受入先などを表すプラント。プラントの内部で在庫を区分する保管場所とは単位が異なる。",
	EBELP:
		"一枚の発注の中で明細を識別する。同じ品目の二行でも、発注番号と明細番号を組み合わせれば区別できる。",
	EBELN:
		"どの購買伝票かを示す番号。一件の発注明細に絞るには明細番号 EBELP も指定する。",
};
const areasForDesk = { 経理: "FI", "購買・製造": "MM", BASIS: "BASIS" };
const termDifficulty = [
	new Set(
		"account account-balance accounts-payable accounts-receivable asset balance-sheet bank-statement company-code credit customer debit depreciation expense fixed-asset invoice inventory journal-entry liability line-item payment posting posting-date purchase-order raw-materials revenue sales-order supplier plant storage-location finished-goods goods-receipt goods-issue transaction-code job-log background-job cost-center ledger open-item work-in-process".split(
			" ",
		),
	),
	new Set(
		"extension-ledger contra-node idempotency atomic-commit receiver-tracing-factor residual-item negative-posting reconciliation-account recovery-point-objective recovery-time-objective value-mapping non-leading-ledger gr-ir-clearing-account movement-type clearing-date four-eyes-principle accrued-interest one-exposure closing-value-date-balance cash-position-profile cash-flow-reconciliation act-365-fixed transport-return-code underlying-ledger outgoing-bank-clearing-account".split(
			" ",
		),
	),
];
function relatedTerms(text, keys) {
	const set = new Set(keys);
	for (const t of quizTerms.values()) {
		const labels = t.match || [t.english, t.japanese];
		if (
			labels.some(
				(label) =>
					label &&
					label.length >= 2 &&
					text.toLowerCase().includes(label.toLowerCase()),
			)
		)
			set.add(t.key);
	}
	return [...set];
}
function plausible(items, current, label, sameGroup) {
	const candidates = items.filter((other) => label(other) !== label(current));
	return [
		...new Set([...candidates.filter(sameGroup), ...candidates].map(label)),
	].slice(0, 9);
}
function deskFor(area) {
	if (/^(BASIS|IAM)/.test(area)) return "BASIS";
	if (/^(MM|PP|CO|SD)/.test(area)) return "購買・製造";
	return "経理";
}
for (const c of dispatchCards) {
	const code = c.fullCode || c.answer,
		[table, field] = code.split("-");
	const note = codeNotes[table],
		app = quizApps.get(table);
	c.id ??= c.kind + "/" + code;
	c.tags = [areasForDesk[c.desk], c.kind];
	if (c.context === tableFieldTag || c.tableCode) c.tags.push(tableFieldTag);
	if (c.tableCode === "ACDOCA") c.tags.push("ACDOCA");
	c.level =
		c.kind === "English name"
			? 1
			: c.kind === "判断" || code.startsWith("/")
				? 3
				: 2;
	const keys = note?.slice(2) || app?.term_keys || [];
	if (field && fieldNotes[field])
		c.explanation +=
			"。" +
			(table === "EKKO" && field === "BUKRS"
				? "発注をどの会社の帳簿に対応させるかを示す。同一仕入先への発注も会社別に扱える。"
				: fieldNotes[field]);
	else if (note && !c.explanation.includes(note[1]))
		c.explanation += " " + note[1];
	else if (app) c.explanation += " " + app.evidence_ja;
	c.termKeys = relatedTerms(
		[c.question, c.context, c.answer, c.explanation].join(" "),
		keys,
	);
	if (app) c.article = "app-" + app.key;
}
const technicalDomains = ["取引コード", "テーブル", "列名", "コード値"];
for (const t of quizReference.terms) {
	if (technicalDomains.includes(t.domain)) continue;
	const area = t.areas[0] || "FI",
		desk = deskFor(area);
	const clue = t.definition_ja.split("。")[0];
	const simple = termDifficulty[0].has(t.key);
	const question = simple
		? "「" + t.japanese + "」の英語名は？"
		: clue + "。この用語の英語名は？";
	dispatchCards.push({
		id: "term/" + t.key,
		desk,
		kind: "用語",
		context: t.areas.join(" / "),
		question,
		answer: t.english,
		alternatives: plausible(
			quizReference.terms,
			t,
			(item) => item.english,
			(item) => item.areas.includes(area),
		),
		explanation: t.definition_ja,
		example: t.example_en + "　" + t.example_ja,
		termKeys: relatedTerms(t.japanese + " " + t.definition_ja, [t.key]),
		tags: [...new Set([...t.areas, "用語"])],
		level: termDifficulty[0].has(t.key)
			? 1
			: termDifficulty[1].has(t.key)
				? 3
				: 2,
		article: "glossary-" + t.key,
	});
}
const appType = (key) =>
	/^[fw]\d{4}[a-z]?$/.test(key) ? "Fiori App ID" : "T-code";

// Resolve a selected distractor in the question's own table or code family.
const otherTransactions = {
	FB01: "Post Document · 会計伝票を転記",
	FB08: "Reverse Document · 会計伝票を反対仕訳で取り消す",
	FBRA: "Reset Cleared Items · 明細の消込をリセット",
	FBL1N: "Vendor Line Item Display · 仕入先の明細",
	FS10N: "G/L Account Balance Display · 総勘定元帳の勘定残高",
	ME22N: "Change Purchase Order · 発注を変更",
	MIGO: "Goods Movement · 物品移動を記録",
	SPAD: "Spool Administration · 出力機器などの設定",
	SM21: "System Log · システムのログ",
	SU56: "User Authorization Buffer · ユーザーの権限バッファ",
	SU01: "User Maintenance · ユーザーを保守",
	SM12: "Lock Entries · ロックエントリ",
	"/IWBEP/ERROR_LOG": "Gateway Backend Error Log · バックエンドのエラーログ",
	ST22: "ABAP Dump Analysis · 実行時エラーのダンプを分析",
};

function choiceMeaning(card, choice) {
	if (card.technicalCode) return quizTerms.get(choice.toLowerCase())?.japanese;
	if (card.word) {
		const read = card.wordTask === "read";
		const other = sapWords.find(
			(w) => (read ? w.meaning : w.german) === choice,
		);
		return other && (read ? other.german : other.meaning);
	}
	if (card.rootCode) {
		const entry = card.direction.endsWith("-code")
			? rootsByCode.get(choice)
			: rootEntries.find((r) => r.german === choice);
		if (entry)
			return [
				card.direction.endsWith("-code") ? entry.german : entry.code,
				entry.japanese,
			].join(" · ");
	}

	if (card.kind === "English name") {
		return dispatchCards.find(
			(other) =>
				other.kind === card.kind &&
				other.context === card.context &&
				other.answer === choice,
		)?.fullCode;
	}
	if (card.kind === "Field") {
		const table = card.fullCode.split("-")[0];
		return fieldGroups
			.find((group) => group.table === table)
			?.fields.find(([field]) => field === choice)?.[1];
	}
	if (["Fiori App ID", "T-code", "Table"].includes(card.kind)) {
		return (
			codeNotes[choice]?.[0] ||
			quizApps.get(choice)?.english ||
			namedCodes.find((item) => item[2] === choice)?.[3] ||
			otherTransactions[choice]
		);
	}
}

for (const a of quizReference.apps) {
	const kind = appType(a.key),
		code = a.key.toUpperCase();
	if (dispatchCards.some((c) => c.kind === kind && c.answer === code)) continue;
	// Both SE09 and SE10 open Transport Organizer.
	if (a.key === "se10") continue;
	const aliases = a.key === "se09" ? ["SE10"] : [];
	const group = quizReference.apps.filter(
		(o) => appType(o.key) === kind && !aliases.includes(o.key.toUpperCase()),
	);
	dispatchCards.push({
		id: "app/" + a.key,
		desk: deskFor(a.area),
		kind,
		context: a.area,
		question: a.english + "（" + a.japanese + "）を開く " + kind + " は？",
		answer: code,
		aliases,
		alternatives: plausible(
			group,
			a,
			(o) => o.key.toUpperCase(),
			(o) => o.area === a.area,
		),
		explanation:
			a.english +
			"（" +
			a.japanese +
			"）。" +
			a.evidence_ja +
			(aliases.length ? " SE09 と SE10 のどちらも正解。" : ""),
		example: a.lab_ja,
		termKeys: relatedTerms(a.english + " " + a.japanese, a.term_keys),
		tags: [
			...new Set([
				a.area,
				kind,
				...(kind === "T-code" ? ["英日 → コード"] : []),
			]),
		],
		level: kind === "Fiori App ID" ? 3 : 2,
		article: "app-" + a.key,
	});
}
