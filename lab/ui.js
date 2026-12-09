import { api } from "./transport.js";
const $ = (id) => document.getElementById(id);
function el(tag, text, className) {
	const node = document.createElement(tag);
	if (text !== undefined) node.textContent = text;
	if (className) node.className = className;
	return node;
}
function button(text, act, cls) {
	const b = el("button", text, cls);
	b.type = "button";
	b.addEventListener("click", act);
	return b;
}
function input(type, value = "") {
	const i = el("input");
	i.type = type;
	i.value = value;
	return i;
}
function label(text, field) {
	const l = el("label", text);
	l.append(field);
	return l;
}
function block(title, ...children) {
	const box = el("section", undefined, "block");
	const head = el("div", undefined, "block-head");
	head.append(el("h2", title));
	box.append(head, ...children);
	return box;
}
const sections = {
	overview: ["帳簿の概況", "General ledger"],
	trial: [
		"試算表・財務諸表",
		"Financial statements",
		[
			"trial",
			"posting-figures",
			"gl-items",
			"balance",
			"income",
			"cash-bridge",
			"fiscal",
			"fsv",
			"fsv-map",
			"carryforward",
			"ledger-bridge",
		],
	],
	open: [
		"債権・債務",
		"Open items",
		[
			"aging",
			"open",
			"partner-items",
			"cash-matches",
			"advance-requests",
			"advances",
			"paylist",
			"payment-history",
			"payment-evidence",
			"dunning",
			"dunning-history",
			"terms",
			"fx",
		],
	],
	stock: [
		"製造・在庫",
		"Manufacturing",
		[
			"stock",
			"orders",
			"costing",
			"center-actuals",
			"center-lines",
			"distribution",
			"purchases",
			"purchase-history",
			"invoice-check",
			"grir",
			"gl-clear-proposal",
			"grir-position",
			"grir-maintenance",
		],
	],
	close: [
		"決算レビュー",
		"Period end",
		[
			"close-review",
			"posting-periods",
			"journal-verification",
			"audit",
			"bank",
			"bank-files",
			"bank-evidence",
			"pool-loans",
			"pool-rates",
			"pool-interest",
			"assets",
			"tax-summary",
			"tax",
			"accruals",
		],
	],
	documents: ["伝票を探す", "Document search"],
	post: ["伝票を転記", "Document entry"],
};
const reports = {
	"ledger-bridge": "元帳間の差額",
	"posting-figures": "借方・貸方の取引高明細",
	fsv: "財務諸表 · LAB1",
	"fsv-map": "財務諸表項目と勘定の対応",
	fiscal: "年度試算表",
	carryforward: "期首残高の内訳",
	accruals: "未払費用の台帳",
	purchases: "発注の数量履歴",
	"purchase-history": "発注履歴（入庫・請求・GR/IR 整備）",
	"invoice-check": "入荷と仕入請求の照合",
	"tax-summary": "税コード別の月計",
	tax: "課税明細",
	trial: "Trial balance · 試算表",
	balance: "Balance sheet · 貸借対照表",
	income: "Income statement · 損益計算書",
	"cash-bridge": "利益から預金へ",
	"gl-items": "総勘定元帳の明細と消込履歴",
	"gl-clear-proposal": "GR/IR 自動消込の候補",
	"grir-position": "入庫別の GR/IR 数量と金額",
	"grir-maintenance": "GR/IR 整備伝票と取消",
	"pool-rates": "会社間貸借の契約利率",
	"pool-interest": "会社間利息の計上と決済",
	"posting-periods": "月末締めの履歴",
	"journal-verification": "仕訳の申請・審査履歴",
	aging: "Aging · 滞留日数",
	"partner-items": "得意先・仕入先明細の消込履歴",
	"cash-matches": "入金と消込候補",
	open: "Open items · 未消込明細",
	"advance-requests": "前払依頼の支払残",
	advances: "仕入先前払金明細",
	paylist: "支払候補",
	"payment-history": "支払案と実行履歴",
	"payment-evidence": "支払案から銀行明細を照合",
	dunning: "督促対象の判定",
	"dunning-history": "督促提案と通知の履歴",
	terms: "早期支払条件",
	fx: "外貨建債権",
	stock: "在庫数量と簿価",
	orders: "製造指図",
	costing: "仕掛品と製造差異",
	"center-actuals": "原価センタ別実績",
	"center-lines": "原価センタの費用明細",
	distribution: "配賦の根拠",
	grir: "GR/IR · 請求未着の入荷",
	"close-review": "月末確認事項",
	audit: "統制勘定の照合",
	"bank-files": "銀行明細ファイル",
	"bank-evidence": "銀行照合表",
	"pool-loans": "資金プールの貸借台帳",
	bank: "銀行の未照合明細",
	assets: "固定資産台帳",
};
const matchBasis = {
	"reference-and-amount": "指定番号と同額",
	"amount-only": "金額のみ一致",
	"several-invoices": "候補請求が複数",
	"competing-receipts": "同じ請求に複数の入金",
	"reference-not-open": "指定先は未消込一覧にない",
	"reference-difference": "指定先と金額が異なる",
	"no-exact-amount": "同額の候補なし",
};
const headings = {
	reporting_JPY: "報告残高（円）",
	comparison_JPY: "比較残高（円）",
	difference_JPY: "報告 − 比較（円）",
	contribution_JPY: "合計への寄与（円）",
	receipt_outstanding: "当該入庫の残数量",
	grir_credit_change_JPY: "GR/IR 貸方増減（円）",
	action_day: "操作日",
	posting_day: "転記予定日",
	document_day: "証憑日",
	submission: "提出版",
	requester: "申請者",
	processor: "処理担当",
	line_args: "提出した仕訳",
	journal: "転記済仕訳",
	posting_date: "転記日",
	clearing: "消込伝票",
	clearing_date: "消込日",
	last_reset: "直近の消込取消",
	reset_date: "取消日",
	reset_target: "取消対象の消込",
	match_id: "照合伝票",
	received_JPY: "入金額 JPY",
	advance: "前払伝票",
	request: "前払依頼",
	requested_JPY: "依頼額 JPY",
	applied_JPY: "充当額 JPY",
	refunded_JPY: "返金額 JPY",
	available_JPY: "未充当残 JPY",
	paid_JPY: "支払額 JPY",
	advice_reference: "指定された請求",
	referenced_open_JPY: "指定先の未消込額 JPY",
	candidate_invoice: "候補の請求",
	invoice_count: "この入金の候補数",
	receipt_count: "この請求を候補とする入金数",
	match_basis: "判定の根拠",
	center: "Cost center · 原価センタ",
	sender: "配賦元",
	receiver: "配賦先",
	weight: "比率",
	allocated_JPY: "配賦額 JPY",
	source_doc: "元伝票",
	loan: "元貸借伝票",
	original_action: "貸付・借入",
	counterparty: "相手会社",
	bank_reference: "振替参照",
	principal_JPY: "当初元本",
	returned_JPY: "返済済元本",
	outstanding_principal_JPY: "残元本",
	source_line: "元の行番号",
	reversal: "取消伝票",
	debit_JPY: "Debit · 借方",
	journal_credit_JPY: "Credit · 貸方",
	code: "科目番号",
	account: "Account",
	name: "科目名",
	debit_turnover: "借方取引高",
	credit_turnover: "貸方取引高",
	period: "会計期間",
	opening_signed_JPY: "期首残高 JPY",
	closing_signed_JPY: "期末残高 JPY",
	debit_balance: "借方残高",
	credit_balance: "貸方残高",
	day: "Posting date",
	id: "伝票番号",
	kind: "取引",
	arguments: "取引内容",
	ordinal: "行",
	debit_minus_credit: "借方 − 貸方",
	month_to_date_JPY: "当月累計 JPY",
	as_of_JPY: "基準日残高 JPY",
	due: "支払期日",
	doc: "伝票番号",
	party: "取引先",
	item: "明細伝票",
	proposal: "提案番号",
	notice: "通知記録",
	previous_notice: "直前の通知",
	supplier: "仕入先",
	next_run: "次回支払日",
	payment: "支払伝票",
	terms_doc: "条件の伝票",
	statement: "取込伝票",
	sequence: "明細表番号",
	statement_id: "銀行の明細表 ID",
	imported: "取込日",
	booking_day: "銀行記帳日",
	value_day: "起算日",
	offset_docs: "充当元伝票",
	control_reason: "保留・解除の根拠",
	payment_run: "支払実行",
	book_movement_JPY: "帳簿の預金増減 JPY",
	bank_line: "銀行明細行",
	bank_reference: "銀行参照",
	bank_amount_JPY: "明細行全体の増減 JPY",
	proposed_cash_JPY: "予定支払額 JPY",
	offered_discount_JPY: "当日割引額 JPY",
	block_doc: "保留伝票",
	disposition: "判定",
	level: "督促段階",
	credit_JPY: "充当可能額 JPY",
	outstanding_JPY: "請求残 JPY",
	days_overdue: "期日からの日数",
	reference: "対象",
	finding: "確認事項",
	job: "製造指図",
	origin: "起算伝票",
	general_ledger_JPY: "G/L 残高",
	independent_detail_JPY: "補助明細",
	control: "照合対象",
};
const amountColumns = new Set([
	"debit_turnover",
	"credit_turnover",
	"debit_balance",
	"credit_balance",
	"debit_minus_credit",
	"amount",
	"JPY",
	"actual_wages",
	"posted_WIP",
	"valued_WIP",
	"variance_to_post",
	"accumulated",
	"cost",
	"residual",
]);
const docColumns = new Set([
	"clearing",
	"confirmation",
	"maintenance",
	"cancellation",
	"last_reset",
	"reset",
	"reset_target",
	"match_id",
	"advance",
	"request",
	"candidate_invoice",
	"advice_reference",
	"id",
	"doc",
	"job",
	"receipt",
	"po",
	"origin",
	"invoice",
	"item",
	"proposal",
	"notice",
	"payment",
	"terms_doc",
	"statement",
	"previous_notice",
	"payment_run",
	"bank_line",
	"block_doc",
	"source_doc",
	"loan",
	"reversal",
]);
const money = (s) => BigInt(s).toLocaleString("ja-JP");
const day = () => $("day").value;
let active = "overview",
	reportName = "",
	revision = 0,
	detailRevision = 0,
	ctx;
let query = "",
	page = 0,
	history = [];
let financialLedger = "0L";
let glFilter = { code: "2100", status: "ALL", from: "", po: "" };
let statementComparison = "",
	comparisonLedger = "0L";
const selectedLedger = () =>
	active === "trial" && reportName !== "ledger-bridge" ? financialLedger : "0L";
const readReport = (name) =>
	api("/api/report", { day: day(), name, ledger: selectedLedger() });
function journalSides(data) {
	const at = data.columns.indexOf("debit_minus_credit"),
		kind = data.columns.indexOf("kind");
	if (at < 0) return data;
	const columns = [...data.columns];
	columns.splice(at, 1, "debit_JPY", "journal_credit_JPY");
	const rows = data.rows
		.filter((row) => row[3])
		.map((row) => {
			const amount = BigInt(row[at]),
				negative = row[kind] === "negative-reverse",
				out = [...row];
			out.splice(
				at,
				1,
				(negative ? amount < 0n : amount > 0n) ? amount.toString() : "",
				(negative ? amount > 0n : amount < 0n) ? (-amount).toString() : "",
			);
			return out;
		});
	return { columns, rows };
}
function grid(data, mode = "", ledger = selectedLedger(), at = day()) {
	const open = (type, id, book = ledger, date = at) =>
		inspect(type, id, book, date);
	if (!data.rows.length) return el("p", "該当する明細はありません。", "empty");
	const wrap = el("div", undefined, "grid-wrap");
	const table = el("table"),
		tr = el("tr");
	const numeric = (key) => amountColumns.has(key) || key.endsWith("_JPY");
	for (const key of data.columns)
		tr.append(el("th", headings[key] || key, numeric(key) ? "num" : ""));
	table.createTHead().append(tr);
	const body = table.createTBody();
	for (const row of data.rows) {
		const tr = body.insertRow();
		const code = row[data.columns.indexOf("code")];
		for (const [i, value] of row.entries()) {
			const key = data.columns[i],
				td = tr.insertCell();
			const number = numeric(key) && /^-?\d+$/.test(value);
			if (number) td.className = "num";
			const text = number
				? money(value)
				: key === "match_basis"
					? matchBasis[value] || value
					: value;
			if (mode === "preview") {
				td.textContent = text;
			} else if (mode === "payment-evidence" && key === "offset_docs") {
				for (const doc of JSON.parse(value))
					td.append(button(doc, () => open("document", doc)));
			} else if (["fsv", "fsv-comparison"].includes(mode) && key === "node") {
				td.append(button(text, () => open("node", value)));
			} else if (
				mode === "fsv-comparison" &&
				["reporting_JPY", "comparison_JPY"].includes(key)
			) {
				const other = key === "comparison_JPY",
					node = row[data.columns.indexOf("node")];
				td.append(
					button(text, () =>
						open(
							"node",
							node,
							other ? comparisonLedger : ledger,
							other ? statementComparison : at,
						),
					),
				);
			} else if (mode === "carry-sources" && key === "source_code") {
				td.append(
					button(text, () =>
						open(
							"account",
							value,
							ledger,
							String(Number(at.slice(0, 4)) - 1).padStart(4, "0") + "-12-31",
						),
					),
				);
			} else if (mode === "center-actuals" && key === "center") {
				td.append(button(value, () => open("center", value)));
			} else if (mode === "fsv-map" && key === "code") {
				td.append(button(text, () => open("account", value)));
			} else if (mode === "trial" && code !== "TOTAL" && (i <= 1 || number)) {
				td.append(button(text, () => open("account", code)));
			} else if (mode === "fiscal" && key === "code" && /^\d{4}$/.test(value)) {
				td.append(button(text, () => open("account", value, ledger)));
			} else if (mode === "account-periods" && key === "period") {
				td.append(
					button(text, () => open("period", code + " " + value, ledger)),
				);
			} else if (
				((docColumns.has(key) &&
					!(mode === "pool-interest" && key === "notice")) ||
					(mode === "journal-verification" &&
						["event", "submission", "journal"].includes(key))) &&
				value &&
				mode !== "header" &&
				mode !== "entries"
			) {
				td.append(button(text, () => open("document", value)));
			} else if (key === "account" && /^\d{4}$/.test(value)) {
				td.append(
					button(text, () =>
						open(
							"account",
							value,
							mode === "period-items"
								? ledger
								: row[data.columns.indexOf("storage_ledger")] || ledger,
						),
					),
				);
			} else {
				td.textContent = text;
			}
		}
	}
	wrap.append(table);
	return wrap;
}
async function inspect(
	type,
	id,
	ledger = selectedLedger(),
	at = day(),
	remember = true,
) {
	const run = ++detailRevision;
	const dialog = $("detail"),
		pane = $("detail-content");
	if (!dialog.open) {
		history = [];
		dialog.showModal();
	}
	if (remember) history.push([type, id, ledger, at]);
	const titles = {
		account: ["Account line items · " + ledger, "科目 "],
		period: ["Posting period · " + ledger, "期間明細 "],
		center: ["Cost center line items", "原価センタ "],
		node: ["Financial statement item · " + ledger, "財務諸表項目 "],
		document: ["Document flow", "伝票 "],
	};
	$("detail-type").textContent = titles[type][0] + " · " + at;
	$("detail-title").textContent = titles[type][1] + id;
	pane.replaceChildren();
	if (history.length > 1)
		pane.append(
			button(
				"← 前の照会",
				() => {
					history.pop();
					inspect(...history.at(-1), false);
				},
				"text-link",
			),
		);
	try {
		if (type === "center") {
			const data = await api("/api/report", {
				day: at,
				name: "center-lines",
				ledger,
			});
			const column = data.columns.indexOf("center");
			data.rows = data.rows.filter((row) => row[column] === id);
			if (run === detailRevision)
				pane.append(block("基準日までの費用明細", grid(data, "", ledger, at)));
		} else if (type === "node") {
			const total = id.startsWith("SYS.");
			const carry = id === "SYS.BF";
			const name = carry ? "carryforward" : total ? "fsv" : "fsv-map";
			const data = await api("/api/report", { day: at, name, ledger });
			let title = "基準日に割り当てられた勘定",
				mode = name;
			if (carry) {
				data.rows = data.rows.filter(
					(row) => row[data.columns.indexOf("destination")] === "RE-BF",
				);
				title = "前年度末までの損益勘定（借方正）";
				mode = "carry-sources";
			} else if (total) {
				const sections =
					id === "SYS.A"
						? ["asset"]
						: id === "SYS.C"
							? ["claim"]
							: ["revenue", "expense"];
				const section = data.columns.indexOf("section"),
					amount = data.columns.indexOf("amount_JPY");
				data.rows = data.rows.filter(
					(row) => sections.includes(row[section]) && row[amount] !== "0",
				);
				data.columns.push("contribution_JPY");
				for (const row of data.rows)
					row.push(
						String(
							BigInt(row[amount]) * (row[section] === "expense" ? -1n : 1n),
						),
					);
				title = "合計を構成する財務諸表項目";
			} else {
				const column = data.columns.indexOf("selected_node");
				data.rows = data.rows.filter((row) => row[column] === id);
			}
			if (run === detailRevision)
				pane.append(block(title, grid(data, mode, ledger, at)));
		} else if (type === "account") {
			const fields = { day: at, code: id, ledger };
			const [data, periods] = await Promise.all([
				api("/api/account", fields),
				api("/api/account-periods", fields),
			]);
			if (run === detailRevision)
				pane.append(
					block("期間別残高", grid(periods, "account-periods", ledger, at)),
					block("総勘定元帳明細", grid(data, "account", ledger, at)),
				);
		} else if (type === "period") {
			const [code, period] = id.split(" ");
			const items = await api("/api/account", {
				day: at,
				code,
				period,
				ledger,
			});
			if (run === detailRevision)
				pane.append(
					block("この期間の転記", grid(items, "period-items", ledger, at)),
				);
		} else {
			const data = await api("/api/trace", { day: at, id });
			if (run !== detailRevision) return;
			const entries = journalSides(data.entries);
			const isOrder =
				data.header.rows[0][data.header.columns.indexOf("kind")] === "po";
			const purchases = isOrder
				? await api("/api/report", {
						day: at,
						name: "purchase-history",
						po: id,
					})
				: null;
			if (run !== detailRevision) return;
			pane.append(
				block("伝票ヘッダ", grid(data.header, "header", ledger, at)),
				...(purchases
					? [
							block(
								"この発注の入庫・請求履歴",
								grid(purchases, "purchase-history", ledger, at),
							),
						]
					: []),
				block("仕訳明細", grid(entries, "entries", ledger, at)),
				block("参照元の伝票", grid(data.sources, "", ledger, at)),
				block("基準日までの後続伝票", grid(data.subsequent, "", ledger, at)),
				...(data.centers.rows.length
					? [block("原価センタへの割当", grid(data.centers, "", ledger, at))]
					: []),
			);
		}
	} catch (e) {
		if (run === detailRevision) pane.append(el("p", e.message, "error"));
	}
}
$("dismiss").onclick = () => $("detail").close();
$("detail").addEventListener("close", () => {
	// A queued close event can arrive after the next keyboard inquiry opens.
	if (!$("detail").open) detailRevision++;
});
function nav(key, requested) {
	active = key;
	reportName = requested || sections[key][2]?.[0] || "";
	for (const item of $("menu").children) {
		if (item.dataset.key === key) item.setAttribute("aria-current", "page");
		else item.removeAttribute("aria-current");
	}
	render();
}
for (const [key, [title]] of Object.entries(sections)) {
	const b = button(title, () => nav(key));
	b.dataset.key = key;
	b.disabled = true;
	$("menu").append(b);
}
function navReport(key, name, ledger = "0L") {
	financialLedger = ledger;
	nav(key, name);
}
async function overview() {
	const {
		trial,
		income,
		review: notes,
	} = await api("/api/overview", { day: day() });
	const net = (code) => {
		const row = trial.rows.find((r) => r[0] === code);
		return BigInt(row[4]) - BigInt(row[5]);
	};
	const cards = el("div", undefined, "cards");
	for (const [title, amount, action] of [
		["Bank · 預金", net("1000"), () => inspect("account", "1000")],
		[
			"Profit · 当月利益",
			income.rows.at(-1)[2],
			() => navReport("trial", "income"),
		],
		["Work in process · 仕掛品", net("1210"), () => inspect("account", "1210")],
	]) {
		const card = button("", action, "card");
		card.append(el("small", title), el("strong", "¥" + money(amount)));
		cards.append(card);
	}
	return [
		cards,
		block(
			"主要勘定の残高  ·  JPY",
			grid(
				{
					...trial,
					columns: ["code", "account", "debit_balance", "credit_balance"],
					rows: trial.rows
						.filter((r) => r[0] !== "TOTAL" && (r[4] !== "0" || r[5] !== "0"))
						.map((r) => [r[0], r[1], r[4], r[5]]),
				},
				"trial",
			),
		),
		block(reports["close-review"], grid(notes)),
	];
}
async function documents() {
	const data = await api("/api/documents", { day: day(), q: query, page });
	const form = el("form", undefined, "filters"),
		search = input("search", query),
		submit = el("button", "検索", "primary");
	search.setAttribute("aria-label", "伝票を検索");
	search.placeholder = "番号・取引先・取引から検索";
	form.append(search, submit);
	form.onsubmit = (e) => {
		e.preventDefault();
		query = search.value;
		page = 0;
		render();
	};
	const bar = el("div", undefined, "pager");
	const previous = button("前へ", () => {
			page--;
			render();
		}),
		next = button("次へ", () => {
			page++;
			render();
		});
	previous.disabled = page === 0;
	next.disabled = (page + 1) * 50 >= data.count;
	bar.append(
		el(
			"span",
			data.count
				? page * 50 +
						1 +
						"–" +
						Math.min((page + 1) * 50, data.count) +
						" / " +
						data.count +
						" 件"
				: "0 件",
		),
		previous,
		next,
	);
	return [form, block("転記済みの伝票", grid(data)), bar];
}
const forms = {
	journal: [
		"一般仕訳",
		[
			"証憑番号",
			"証憑日",
			"借方科目",
			"借方金額",
			"貸方科目",
			"貸方金額",
			"追加明細（任意・科目 D/C 金額）",
		],
	],
	distribute: [
		"原価センタ間の配賦",
		["元の仕訳伝票", "元の行番号", "受取センタと比率（例 ASSY 2 PACK 1）"],
	],
	"pool-lend": ["会社間貸付", ["借手", "銀行参照", "元本"]],
	"pool-borrow": ["会社間借入", ["貸手", "銀行参照", "元本"]],
	"pool-collect": [
		"貸付の元本回収",
		["当初貸付の伝票", "返済の銀行参照", "回収額"],
	],
	"pool-repay": [
		"借入の元本返済",
		["当初借入の伝票", "返済の銀行参照", "返済額"],
	],
	capital: ["出資の受入", ["金額"]],
	expense: ["費用の支出", ["金額"]],
	"ar-invoice": [
		"得意先請求書",
		["得意先", "証憑番号", "証憑日", "支払期日", "金額", "税の取扱い（任意）"],
	],
	cash: ["入金", ["得意先", "金額", "参照請求（任意）"]],
	clear: ["入金消込", ["請求伝票", "入金伝票（複数可）"]],
	residual: ["残余明細による消込", ["請求伝票", "入金伝票（複数可）"]],
	reset: ["消込取消", ["消込伝票"]],
	"ap-invoice": [
		"仕入先請求書",
		["仕入先", "証憑番号", "証憑日", "支払期日", "金額", "税の取扱い（任意）"],
	],
	pay: ["支払", ["請求伝票", "貸方票（任意・複数可）"]],
	block: ["支払保留", ["請求伝票", "理由コード"]],
	"advance-request": [
		"仕入先前払依頼",
		["仕入先", "証憑番号", "支払期日", "金額"],
	],
	"advance-direct": ["仕入先への直接前払", ["仕入先", "証憑番号", "金額"]],
	"advance-pay": ["依頼に基づく前払", ["前払依頼の伝票", "金額"]],
	"advance-apply": [
		"前払金を請求に充当",
		["前払伝票", "仕入先請求伝票", "金額"],
	],
	"advance-refund": ["前払金の返金", ["前払伝票", "金額"]],
	"pay-propose": ["支払案を作成", ["仕入先", "次回支払日 YYYY-MM-DD"]],
	"pay-run": ["支払案を実行", ["支払案の番号"]],
	"dun-propose": ["督促提案を保存", ["得意先"]],
	"dun-notice": ["督促通知を帳簿に記録", ["督促提案の番号"]],
	"dun-block": ["督促保留", ["請求または残余明細", "理由コード"]],
	"dun-release": ["督促保留の解除", ["請求または残余明細", "理由コード"]],
	release: ["支払保留解除", ["請求伝票", "理由コード"]],
	"credit-note": ["貸方票", ["請求伝票", "証憑番号", "証憑日", "税込金額"]],
	terms: [
		"早期支払条件",
		[
			"請求伝票",
			"起算日",
			"第1期限までの日数",
			"第1割引率（bp）",
			"第2段階（任意・日数 bp）",
		],
	],
	"discount-pay": [
		"割引を受けて支払",
		["請求伝票", "実支払金額", "貸方票（任意・複数可）"],
	],
	"discount-receive": [
		"割引を認めて回収",
		["請求伝票", "実入金額", "貸方票（任意・複数可）"],
	],
	"bank-line": ["銀行明細の登録", ["銀行参照番号", "入出金区分", "金額"]],
	reconcile: ["銀行照合", ["銀行明細の伝票番号", "帳簿の伝票番号（複数可）"]],
	unmatch: ["銀行照合の取消", ["銀行照合伝票"]],
	"negative-reverse": [
		"マイナス転記による取消",
		["元の G/L 伝票", "取消理由（DUPLICATE / WRONG-ACCOUNT）"],
	],
	reverse: ["反対仕訳", ["元伝票"]],
	po: [
		"発注",
		[
			"仕入先",
			"部材",
			"数量",
			"発注単価（任意）",
			"許容率（任意・単価指定時・bp）",
		],
	],
	receive: ["入荷", ["発注伝票", "数量"]],
	bill: [
		"入荷残数の仕入請求",
		["入荷伝票", "金額", "支払期日（任意）", "税の取扱い（任意）"],
	],
	"bill-part": [
		"入荷の分割請求",
		["入荷伝票", "数量", "金額", "支払期日（任意）", "税の取扱い（任意）"],
	],
	order: ["製造指図", ["数量"]],
	issue: ["材料払出", ["製造指図", "数量"]],
	labor: ["作業実績", ["製造指図", "数量", "実際賃金（任意）"]],
	finish: ["完成入庫", ["製造指図", "数量"]],
	"wip-value": ["仕掛品評価", ["製造指図"]],
	"settle-order": ["指図差異決済", ["製造指図"]],
	ship: ["製品引渡し", ["得意先", "数量"]],
	invoice: ["出荷参照の売上請求", ["出荷伝票", "販売単価", "支払期日（任意）"]],
	"fx-invoice": [
		"USD 建て請求",
		[
			"得意先",
			"証憑番号",
			"証憑日",
			"支払期日",
			"外貨額（セント）",
			"換算率（JPY / USD）",
		],
	],
	"fx-value": ["外貨評価", ["請求伝票", "換算率（JPY / USD）"]],
	"fx-receipt": ["外貨回収", ["請求伝票", "換算率（JPY / USD）"]],
	acquire: [
		"固定資産取得",
		[
			"資産タグ",
			"仕入先",
			"証憑番号",
			"証憑日",
			"支払期日",
			"取得価額",
			"残存価額",
			"耐用月数",
			"使用開始月",
		],
	],
	depreciate: ["減価償却", ["資産タグ"]],
	dispose: ["固定資産処分", ["資産タグ", "処分対価"]],
	accrue: ["費用の見越計上", ["仕入先", "役務証憑", "金額", "戻入予定日"]],
	"reverse-accrual": ["見越費用の戻入", ["見越伝票（複数可）"]],
	"match-accrual": ["見積りと確定請求の照合", ["見越伝票", "仕入先請求伝票"]],
	adjust: [
		"拡張元帳への調整",
		[
			"元帳",
			"根拠伝票",
			"証憑番号",
			"証憑日",
			"調整明細（科目 D/C 金額を二行以上）",
		],
	],
	"reverse-adjust": ["拡張元帳の反対仕訳", ["調整伝票"]],
	"gl-clear": ["発注明細単位で GR/IR を消込", ["発注番号"]],
	"gl-reset": ["G/L 消込を取消", ["消込伝票", "取消根拠"]],
	close: ["月次締め", []],
};
const groups = [
	["GR/IR 消込", ["gl-clear", "gl-reset"]],
	["会社間資金", ["pool-lend", "pool-borrow", "pool-repay", "pool-collect"]],
	[
		"総勘定元帳",
		[
			"journal",
			"capital",
			"expense",
			"distribute",
			"reverse",
			"negative-reverse",
			"adjust",
			"reverse-adjust",
		],
	],
	[
		"債権・債務",
		[
			"ar-invoice",
			"cash",
			"clear",
			"residual",
			"reset",
			"advance-request",
			"advance-direct",
			"advance-pay",
			"advance-apply",
			"advance-refund",
			"pay-propose",
			"pay-run",
			"dun-propose",
			"dun-notice",
			"dun-block",
			"dun-release",
			"ap-invoice",
			"pay",
			"block",
			"release",
			"credit-note",
			"terms",
			"discount-pay",
			"discount-receive",
		],
	],
	[
		"銀行・外貨",
		[
			"bank-line",
			"reconcile",
			"unmatch",
			"fx-invoice",
			"fx-value",
			"fx-receipt",
		],
	],
	[
		"購買・製造・販売",
		[
			"po",
			"receive",
			"bill",
			"bill-part",
			"order",
			"issue",
			"labor",
			"finish",
			"wip-value",
			"settle-order",
			"ship",
			"invoice",
		],
	],
	[
		"固定資産・決算",
		[
			"acquire",
			"depreciate",
			"dispose",
			"accrue",
			"reverse-accrual",
			"match-accrual",
			"close",
		],
	],
];
function choices(options) {
	const field = el("select");
	for (const [value, title] of options) field.add(new Option(title, value));
	return field;
}
function postingField(field, kind, day) {
	if (kind === "negative-reverse" && field.startsWith("取消理由"))
		return choices([
			["DUPLICATE", "DUPLICATE · 重複入力"],
			["WRONG-ACCOUNT", "WRONG-ACCOUNT · 勘定誤り"],
		]);
	if (field.startsWith("税の取扱い")) {
		const c = kind === "ar-invoice" ? "O" : "I";
		return choices([
			["", "指定なし"],
			[c + "75 NET", "7.5% · 税抜入力"],
			[c + "75 GROSS", "7.5% · 税込入力"],
			[c + "0 NET", "0% · 税コード記録"],
		]);
	}
	if (field.endsWith("科目")) {
		const account = choices([
			["1000", "1000 · Bank"],
			["3000", "3000 · Share capital"],
			["4000", "4000 · Sales revenue"],
			["5100", "5100 · Operating expenses"],
			["5100.UTIL", "5100 · 工場共通 UTIL"],
			["5100.ASSY", "5100 · 組立 ASSY"],
			["5100.FINISH", "5100 · 仕上 FINISH"],
			["5100.PACK", "5100 · 梱包 PACK"],
		]);
		account.value = field.startsWith("借方") ? "5100" : "1000";
		return account;
	}
	if (field === "入出金区分")
		return choices([
			["IN", "IN · 入金"],
			["OUT", "OUT · 出金"],
		]);
	if (field === "部材")
		return choices([
			["KIT", "KIT · フレームキット"],
			["WHEEL", "WHEEL · 車輪"],
		]);
	if (field === "元帳") return choices([["MG", "MG · 管理調整"]]);
	if (
		field === "証憑日" ||
		field.startsWith("支払期日") ||
		field === "戻入予定日" ||
		field === "起算日"
	)
		return input("date", field === "証憑日" || field === "起算日" ? day : "");
	if (field === "使用開始月") return input("month", day.slice(0, 7));
	if ((field.includes("金額") && !field.includes("明細")) || field === "数量") {
		const amount = input("number");
		amount.min = "1";
		amount.max = "1000000000";
		amount.step = "1";
		return amount;
	}
	const entry = input("text");
	if (field.includes("調整明細")) entry.placeholder = "5120 D 7500 2400 C 7500";
	return entry;
}
function posting() {
	const form = el("form", undefined, "form"),
		fields = el("div", undefined, "fields");
	const kind = el("select"),
		pd = input("date", ctx.next || day()),
		id = input("text");
	pd.required = true;
	id.required = true;
	id.maxLength = 64;
	for (const [title, keys] of groups) {
		const group = el("optgroup");
		group.label = title;
		for (const key of keys) group.append(new Option(forms[key][0], key));
		kind.append(group);
	}
	fields.append(
		label("取引", kind),
		label("Posting date · 転記日", pd),
		label("Document ID · 伝票番号", id),
	);
	const args = el("div", undefined, "fields"),
		msg = el("div"),
		actionBar = el("div", undefined, "filters");
	const simulate = el("button", "転記をシミュレート"),
		submit = el("button", "帳簿に転記", "primary");
	simulate.type = "submit";
	submit.type = "submit";
	simulate.className = "secondary";
	msg.setAttribute("role", "status");
	actionBar.append(simulate, submit);
	function fieldsForKind() {
		args.replaceChildren();
		msg.replaceChildren();
		for (const field of forms[kind.value][1]) {
			const i = postingField(field, kind.value, pd.value);
			i.required = !field.includes("任意");
			args.append(label(field, i));
		}
	}
	kind.onchange = fieldsForKind;
	fieldsForKind();
	form.append(fields, args, actionBar, msg);
	function tokens() {
		const vals = Array.from(args.querySelectorAll("input,select")).map((i) =>
			i.value.trim(),
		);
		if (kind.value === "po" && vals[4] && !vals[3])
			throw new Error("許容率を指定する場合は発注単価も入力してください。");
		const argsForEvent =
			kind.value === "journal"
				? [
						vals[0],
						vals[1],
						vals[2],
						"D",
						vals[3],
						vals[4],
						"C",
						vals[5],
						vals[6],
					]
				: vals;
		return [
			pd.value,
			id.value,
			kind.value,
			...argsForEvent.flatMap((v) => (v ? v.split(/\s+/) : [])),
		];
	}
	let edited = 0;
	form.addEventListener("input", () => {
		edited++;
		msg.replaceChildren();
	});
	form.onsubmit = async (e) => {
		e.preventDefault();
		const preview = e.submitter === simulate,
			version = edited;
		simulate.disabled = submit.disabled = true;
		msg.className = "";
		msg.replaceChildren();
		try {
			const payload = tokens(),
				[on, written] = payload;
			const res = await api(preview ? "/api/simulate" : "/api/post", null, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			if (preview) {
				if (edited !== version) return;
				msg.append(
					el(
						"p",
						res.existing
							? "同じ内容の転記済み伝票です。"
							: "シミュレーション結果",
					),
				);
				const entries = journalSides(res.entries);
				msg.append(block("仕訳明細", grid(entries, "preview")));
				for (const [title, data] of [
					["在庫数量の増減", res.movements],
					["消込対象", res.clearing],
					["支払保留", res.controls],
					["支払案の判定", res.payments],
					["転記後の前払明細", res.advances],
					["原価センタへの割当", res.centers],
					["督促判定", res.dunning],
				])
					if (data.rows.length) msg.append(block(title, grid(data, "preview")));
			} else {
				msg.append(
					document.createTextNode(
						res.posted ? "転記しました。 " : "同じ内容の伝票を確認しました。 ",
					),
					button(
						"伝票 " + written + " を照会",
						() => {
							$("day").value = on;
							inspect("document", written);
						},
						"text-link",
					),
				);
				ctx = await api("/api/context");
			}
		} catch (err) {
			msg.className = "error";
			msg.textContent = err.message;
		} finally {
			simulate.disabled = submit.disabled = false;
		}
	};
	return [block("伝票入力", form)];
}
function receiptGraph(data) {
	const groups = new Map();
	for (const values of data.rows) {
		const row = Object.fromEntries(
			data.columns.map((name, i) => [name, values[i]]),
		);
		const key = row.party + " · ¥" + money(row.received_JPY);
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push(row);
	}
	const select = choices([...groups.keys()].map((key) => [key, key]));
	const view = el("div", undefined, "match-graph");
	const svgElement = (name, attrs, text) => {
		const node = document.createElementNS("http://www.w3.org/2000/svg", name);
		for (const [key, value] of Object.entries(attrs))
			node.setAttribute(key, value);
		if (text !== undefined) node.textContent = text;
		return node;
	};
	function draw() {
		const rows = groups.get(select.value);
		const receipts = [...new Set(rows.map((r) => r.receipt))];
		const invoices = [
			...new Set(rows.map((r) => r.candidate_invoice).filter(Boolean)),
		].sort();
		view.replaceChildren();
		if (Math.max(receipts.length, invoices.length) > 16) {
			view.append(
				el(
					"p",
					"明細が多いため、下の一覧で各入金の候補と根拠を確認してください。",
				),
			);
			return;
		}
		const height = 56 + 42 * Math.max(receipts.length, invoices.length);
		const graphic = svgElement("svg", {
			viewBox: "0 0 630 " + height,
			role: "group",
			"aria-label": "得意先・同額入金別の消込候補",
		});
		const y = (i) => 54 + 42 * i;
		const left = new Map(receipts.map((id, i) => [id, y(i)])),
			right = new Map(invoices.map((id, i) => [id, y(i)]));
		graphic.append(
			svgElement("text", { x: 86, y: 22, "text-anchor": "middle" }, "入金伝票"),
			svgElement(
				"text",
				{ x: 544, y: 22, "text-anchor": "middle" },
				"候補の請求",
			),
		);
		for (const row of rows)
			if (row.candidate_invoice)
				graphic.append(
					svgElement("line", {
						x1: 167,
						y1: left.get(row.receipt),
						x2: 463,
						y2: right.get(row.candidate_invoice),
						class: row.advice_reference ? "named-edge" : "amount-edge",
					}),
				);
		function vertices(nodes, x) {
			for (const [id, at] of nodes) {
				const a = svgElement("a", {
					href: "#",
					"aria-label": "伝票 " + id + " を照会",
				});
				a.append(
					svgElement("title", {}, id),
					svgElement("rect", {
						x: x - 81,
						y: at - 15,
						width: 162,
						height: 30,
						rx: 5,
					}),
					svgElement(
						"text",
						{ x, y: at + 5, "text-anchor": "middle" },
						id.length > 17 ? id.slice(0, 15) + "…" : id,
					),
				);
				a.addEventListener("click", (event) => {
					event.preventDefault();
					inspect("document", id);
				});
				graphic.append(a);
			}
		}
		vertices(left, 86);
		vertices(right, 544);
		if (!invoices.length)
			graphic.append(
				svgElement(
					"text",
					{ x: 544, y: y(0) + 5, "text-anchor": "middle" },
					"該当なし",
				),
			);
		view.append(graphic);
	}
	select.onchange = draw;
	draw();
	const body = el("div", undefined, "allocation-body");
	body.append(
		label("得意先と入金額", select),
		view,
		el(
			"p",
			"破線は得意先と金額の一致、実線は指定された請求番号も一致した候補を表す。伝票を選ぶと元の記入を照会できる。",
			"graph-caption",
		),
	);
	return block("入金と請求の候補図", body);
}

function allocationFlow(data) {
	const groups = new Map();
	for (const values of data.rows) {
		const row = Object.fromEntries(
			data.columns.map((name, i) => [name, values[i]]),
		);
		if (!groups.has(row.doc)) groups.set(row.doc, []);
		groups.get(row.doc).push(row);
	}
	const select = choices(
		[...groups]
			.reverse()
			.map(([id, rows]) => [
				id,
				id + " · " + rows[0].day + (rows[0].reversal ? " · 取消済" : ""),
			]),
	);
	select.setAttribute("aria-label", "配賦伝票");
	const diagram = el("div", undefined, "center-flow");
	function draw() {
		const rows = groups.get(select.value),
			first = rows[0];
		const total = rows.reduce((v, r) => v + BigInt(r.allocated_JPY), 0n);
		const sender = el("div", undefined, "flow-sender");
		sender.append(
			el("span", "配賦元", "flow-label"),
			el("strong", first.sender),
			el("span", "¥" + money(total)),
			button(
				first.source_doc + " · 行 " + first.source_line,
				() => inspect("document", first.source_doc),
				"text-link",
			),
		);
		const receivers = el("ul", undefined, "flow-receivers");
		for (const row of rows) {
			const li = el("li");
			const b = button(
				row.receiver,
				() => inspect("center", row.receiver),
				"text-link",
			);
			const bar = el("span", undefined, "flow-bar");
			bar.setAttribute("aria-hidden", "true");
			bar.style.width =
				String(Number((BigInt(row.allocated_JPY) * 10000n) / total) / 100) +
				"%";
			li.append(
				b,
				el("span", "比率 " + row.weight + "　¥" + money(row.allocated_JPY)),
				bar,
			);
			receivers.append(li);
		}
		diagram.replaceChildren(sender, receivers);
	}
	select.onchange = draw;
	draw();
	const body = el("div", undefined, "allocation-body");
	body.append(label("配賦伝票", select), diagram);
	return block("配賦元と配賦先", body);
}

function bankFileForm() {
	const form = el("form", undefined, "form");
	const date = input("date", ctx.next || day()),
		file = input("file");
	date.required = file.required = true;
	file.accept = ".xml,application/xml,text/xml";
	const fields = el("div", undefined, "fields");
	fields.append(label("取込日", date), label("camt.053.001.08 ファイル", file));
	const actions = el("div", undefined, "filters");
	const preview = el("button", "明細をプレビュー", "secondary"),
		post = el("button", "銀行明細を取り込む");
	preview.type = post.type = "submit";
	actions.append(preview, post);
	const message = el("div");
	message.setAttribute("role", "status");
	form.append(fields, actions, message);
	form.oninput = () => message.replaceChildren();
	form.onsubmit = async (event) => {
		event.preventDefault();
		const commit = event.submitter === post,
			current = revision;
		const importDay = date.value;
		post.disabled = preview.disabled = date.disabled = file.disabled = true;
		message.replaceChildren();
		try {
			const chosen = file.files[0];
			if (chosen.size > 2 * 1024 * 1024)
				throw new Error("教材で読み込める XML は2 MiBまでです。");
			const xml = await chosen.text();
			const result = await api("/api/bank-file", null, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ day: importDay, xml, commit }),
			});
			if (current !== revision) return;
			if (commit) {
				$("day").value = importDay;
				ctx = await api("/api/context");
				if (current !== revision) return;
				await render();
				$("notice").textContent =
					result.status === "already imported"
						? "同じ銀行明細を確認しました。 " + result.document
						: "取り込みました。 " + result.document;
			} else {
				message.append(
					el(
						"p",
						result.status === "already imported"
							? "取込済みの銀行明細です。"
							: "プレビュー · 帳簿保存前",
					),
					grid(result.entries, "preview"),
				);
			}
		} catch (err) {
			message.replaceChildren(el("p", err.message, "error"));
		} finally {
			post.disabled = preview.disabled = date.disabled = file.disabled = false;
		}
	};
	return block("電子銀行明細の取込", form);
}
async function glReport(bar) {
	const fiscal = await readReport("fiscal");
	const code = el("select");
	for (const row of fiscal.rows) {
		const key = row[fiscal.columns.indexOf("code")];
		if (/^\d{4}$/.test(key))
			code.add(
				new Option(key + "　" + row[fiscal.columns.indexOf("account")], key),
			);
	}
	if (!Array.from(code.options).some((o) => o.value === glFilter.code))
		code.add(new Option(glFilter.code + "　未登録", glFilter.code));
	code.value = glFilter.code;
	const state = el("select");
	for (const [key, name] of [
		["ALL", "全明細"],
		["OPEN", "未消込"],
		["CLEARED", "消込済"],
	])
		state.add(new Option(name, key));
	const start = input("date", glFilter.from),
		po = input("text", glFilter.po);
	start.max = day();
	function controls() {
		state.disabled = po.disabled = code.value !== "2100";
		if (state.disabled) {
			state.value = "ALL";
			po.value = "";
		}
	}
	state.value = glFilter.status;
	controls();
	code.onchange = controls;
	const fields = el("form", undefined, "filters");
	const apply = el("button", "照会");
	apply.type = "submit";
	fields.append(
		label("G/L 勘定", code),
		label("状態", state),
		label("転記日（開始）", start),
		label("発注番号", po),
		apply,
	);
	fields.onsubmit = (e) => {
		e.preventDefault();
		glFilter = {
			code: code.value,
			status: state.value,
			from: start.value,
			po: po.value.trim(),
		};
		render();
	};
	bar.append(fields);
	const query = {
		day: day(),
		ledger: selectedLedger(),
		code: glFilter.code,
		status: glFilter.status,
	};
	if (glFilter.po) query.po = glFilter.po;
	if (glFilter.from) query.from = glFilter.from;
	return api("/api/gl-items", query);
}
async function render() {
	const run = ++revision,
		pane = $("content");
	const [title, en, names] = sections[active];
	$("title").textContent = title;
	$("section").textContent = en;
	$("notice").textContent = "";
	pane.setAttribute("aria-busy", "true");
	pane.replaceChildren();
	try {
		let nodes;
		if (active === "overview") nodes = await overview();
		else if (active === "documents") nodes = await documents();
		else if (active === "post") nodes = posting();
		else {
			const selector = el("select");
			for (const n of names) selector.add(new Option(reports[n], n));
			selector.value = reportName;
			selector.onchange = () => {
				reportName = selector.value;
				render();
			};
			const bar = el("div", undefined, "filters");
			bar.append(label("帳票", selector));
			if (active === "trial" && reportName !== "ledger-bridge") {
				const book = el("select");
				book.add(new Option("0L · 基礎元帳", "0L"));
				book.add(new Option("MG · 管理調整を含む", "MG"));
				book.value = financialLedger;
				book.onchange = () => {
					financialLedger = book.value;
					render();
				};
				bar.append(label("Ledger · 元帳", book));
			}
			if (reportName === "fsv") {
				const compareDate = input("date", statementComparison);
				const compareBook = el("select");
				for (const code of ["0L", "MG"])
					compareBook.add(new Option(code, code));
				compareBook.value = comparisonLedger;
				compareBook.disabled = !statementComparison;
				compareDate.onchange = () => {
					statementComparison = compareDate.value;
					render();
				};
				compareBook.onchange = () => {
					comparisonLedger = compareBook.value;
					render();
				};
				bar.append(
					label("比較日", compareDate),
					label("比較元帳", compareBook),
				);
			}
			if (reportName === "gl-items") pane.append(bar);
			const compare = reportName === "fsv" && statementComparison;
			const result = compare
				? await api("/api/statement-comparison", {
						day: day(),
						ledger: selectedLedger(),
						comparison_day: statementComparison,
						comparison_ledger: comparisonLedger,
					})
				: reportName === "gl-items"
					? await glReport(bar)
					: await readReport(reportName);
			nodes = [
				bar,
				block(
					reports[reportName],
					grid(result, compare ? "fsv-comparison" : reportName),
				),
			];
			if (reportName === "bank-files") nodes.push(bankFileForm());
			if (reportName === "cash-matches" && result.rows.length)
				nodes.splice(1, 0, receiptGraph(result));
			if (reportName === "distribution" && result.rows.length)
				nodes.splice(1, 0, allocationFlow(result));
		}
		if (revision === run) pane.replaceChildren(...nodes);
	} catch (e) {
		if (revision === run) $("notice").textContent = e.message;
	} finally {
		if (revision === run) pane.setAttribute("aria-busy", "false");
	}
}
$("day").addEventListener("change", () => {
	if ($("day").validity.valid) {
		page = 0;
		render();
	}
});
try {
	ctx = await api("/api/context");
	document.querySelector(".company").textContent = ctx.company;
	const entityName = { L001: "工場子会社", H001: "親会社" }[ctx.company];
	document.querySelector(".unit").textContent = [entityName, ctx.currency]
		.filter(Boolean)
		.join(" · ");
	const today = new Date(),
		local = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
			.toISOString()
			.slice(0, 10);
	const params = new URL(location.href).searchParams;
	$("day").value = params.get("day") || "";
	if (!/^\d{4}-\d{2}-\d{2}$/.test($("day").value))
		$("day").value = ctx.periods.at(-1) || ctx.latest || local;
	for (const item of $("menu").children) item.disabled = false;
	const report = params.get("report");
	const section = Object.keys(sections).find((key) =>
		sections[key][2]?.includes(report),
	);
	if (section) {
		if (report === "gl-items") {
			const code = params.get("account") || "2100",
				status = params.get("status");
			glFilter = {
				code: /^\d{4}$/.test(code) ? code : "2100",
				status:
					code === "2100" && ["OPEN", "CLEARED"].includes(status)
						? status
						: "ALL",
				from: input("date", params.get("from") || "").value,
				po: code === "2100" ? params.get("po") || "" : "",
			};
		}
		if (report === "fsv") {
			statementComparison = input("date", params.get("compare") || "").value;
			comparisonLedger =
				params.get("comparison_ledger") === "MG"
					? "MG"
					: params.get("comparison_ledger") === "0L"
						? "0L"
						: params.get("ledger") === "MG"
							? "MG"
							: "0L";
		}
		navReport(section, report, params.get("ledger") === "MG" ? "MG" : "0L");
	} else nav("overview");
} catch (e) {
	$("notice").textContent = e.message;
}
