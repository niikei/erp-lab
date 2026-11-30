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
			"balance",
			"income",
			"cash-bridge",
			"fiscal",
			"carryforward",
			"ledger-bridge",
		],
	],
	open: [
		"債権・債務",
		"Open items",
		["aging", "open", "paylist", "terms", "fx"],
	],
	stock: [
		"製造・在庫",
		"Manufacturing",
		["stock", "orders", "costing", "purchases", "invoice-check", "grir"],
	],
	close: [
		"決算レビュー",
		"Period end",
		[
			"close-review",
			"audit",
			"bank",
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
	fiscal: "年度試算表",
	carryforward: "期首残高の内訳",
	accruals: "未払費用の台帳",
	purchases: "発注の数量履歴",
	"invoice-check": "入荷と仕入請求の照合",
	"tax-summary": "税コード別の月計",
	tax: "課税明細",
	trial: "Trial balance · 試算表",
	balance: "Balance sheet · 貸借対照表",
	income: "Income statement · 損益計算書",
	"cash-bridge": "利益から預金へ",
	aging: "Aging · 滞留日数",
	open: "Open items · 未消込明細",
	paylist: "支払候補",
	terms: "早期支払条件",
	fx: "外貨建債権",
	stock: "在庫数量と簿価",
	orders: "製造指図",
	costing: "仕掛品と製造差異",
	grir: "GR/IR · 請求未着の入荷",
	"close-review": "月末確認事項",
	audit: "統制勘定の照合",
	bank: "銀行の未照合明細",
	assets: "固定資産台帳",
};
const headings = {
	code: "科目番号",
	account: "Account",
	name: "科目名",
	debit_turnover: "借方取引高",
	credit_turnover: "貸方取引高",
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
	"id",
	"doc",
	"job",
	"receipt",
	"po",
	"origin",
	"invoice",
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
async function api(path, params, options) {
	const resp = await fetch(
		path + (params ? "?" + new URLSearchParams(params) : ""),
		options,
	);
	const data = await resp.json();
	if (!resp.ok) throw new Error(data.error || resp.statusText);
	return data;
}
let financialLedger = "0L";
const selectedLedger = () =>
	active === "trial" && reportName !== "ledger-bridge" ? financialLedger : "0L";
const readReport = (name) =>
	api("/api/report", { day: day(), name, ledger: selectedLedger() });
function grid(data, mode = "") {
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
			const text = number ? money(value) : value;
			if (mode === "trial" && code !== "TOTAL" && (i <= 1 || number)) {
				td.append(button(text, () => inspect("account", code)));
			} else if (
				docColumns.has(key) &&
				value &&
				mode !== "header" &&
				mode !== "entries"
			) {
				td.append(button(text, () => inspect("document", value)));
			} else if (key === "account" && /^\d{4}$/.test(value)) {
				td.append(
					button(text, () =>
						inspect(
							"account",
							value,
							row[data.columns.indexOf("storage_ledger")] || selectedLedger(),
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
async function inspect(type, id, ledger = selectedLedger(), remember = true) {
	const run = ++detailRevision;
	const dialog = $("detail"),
		pane = $("detail-content");
	if (!dialog.open) {
		history = [];
		dialog.showModal();
	}
	if (remember) history.push([type, id, ledger]);
	$("detail-type").textContent =
		type === "account" ? "Account line items · " + ledger : "Document flow";
	$("detail-title").textContent = (type === "account" ? "科目 " : "伝票 ") + id;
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
		if (type === "account") {
			const data = await api("/api/account", { day: day(), code: id, ledger });
			if (run === detailRevision)
				pane.append(block("総勘定元帳明細", grid(data, "account")));
		} else {
			const data = await api("/api/trace", { day: day(), id });
			if (run !== detailRevision) return;
			const entries = {
				...data.entries,
				rows: data.entries.rows.filter((row) => row[3]),
			};
			pane.append(
				block("伝票ヘッダ", grid(data.header, "header")),
				block("仕訳明細", grid(entries, "entries")),
				block("参照元の伝票", grid(data.sources)),
				block("基準日までの後続伝票", grid(data.subsequent)),
			);
		}
	} catch (e) {
		if (run === detailRevision) pane.append(el("p", e.message, "error"));
	}
}
$("dismiss").onclick = () => $("detail").close();
$("detail").addEventListener("close", () => {
	detailRevision++;
});
function nav(key) {
	active = key;
	reportName = sections[key][2]?.[0] || "";
	for (const item of $("menu").children) {
		if (item.dataset.key === key) item.setAttribute("aria-current", "page");
		else item.removeAttribute("aria-current");
	}
	render();
}
for (const [key, [title]] of Object.entries(sections)) {
	const b = button(title, () => nav(key));
	b.dataset.key = key;
	$("menu").append(b);
}
function navReport(key, name) {
	financialLedger = "0L";
	const btn = Array.from($("menu").children).find((b) => b.dataset.key === key);
	for (const item of $("menu").children) item.removeAttribute("aria-current");
	btn.setAttribute("aria-current", "page");
	active = key;
	reportName = name;
	render();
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
		["証憑番号", "証憑日", "借方科目", "借方金額", "貸方科目", "貸方金額"],
	],
	"ap-invoice": [
		"仕入先請求書",
		["仕入先", "証憑番号", "証憑日", "支払期日", "金額", "税の取扱い（任意）"],
	],
	"ar-invoice": [
		"得意先請求書",
		["得意先", "証憑番号", "証憑日", "支払期日", "金額", "税の取扱い（任意）"],
	],
	cash: ["入金", ["得意先", "金額", "参照請求（任意）"]],
	clear: ["入金消込", ["請求伝票", "入金伝票（複数可）"]],
	pay: ["支払", ["請求伝票", "貸方票（任意・複数可）"]],
	reset: ["消込取消", ["消込伝票"]],
	reverse: ["反対仕訳", ["元伝票"]],
};
function posting() {
	const form = el("form", undefined, "form"),
		fields = el("div", undefined, "fields");
	const kind = el("select"),
		pd = input("date", ctx.next || day()),
		id = input("text");
	pd.required = true;
	id.required = true;
	id.maxLength = 64;
	for (const [val, [title]] of Object.entries(forms))
		kind.add(new Option(title, val));
	fields.append(
		label("取引", kind),
		label("Posting date · 転記日", pd),
		label("Document ID · 伝票番号", id),
	);
	const args = el("div", undefined, "fields"),
		msg = el("p"),
		submit = el("button", "帳簿に転記", "primary");
	msg.setAttribute("role", "status");
	function fieldsForKind() {
		args.replaceChildren();
		msg.replaceChildren();
		for (const field of forms[kind.value][1]) {
			let i;
			if (field.startsWith("税の取扱い")) {
				i = el("select");
				const code = kind.value === "ap-invoice" ? "I" : "O";
				for (const [val, title] of [
					["", "指定なし"],
					[code + "75 NET", "7.5% · 税抜入力"],
					[code + "75 GROSS", "7.5% · 税込入力"],
					[code + "0 NET", "0% · 税コード記録"],
				])
					i.add(new Option(title, val));
			} else if (field.endsWith("科目")) {
				i = el("select");
				for (const [code, title] of [
					["1000", "Bank"],
					["3000", "Share capital"],
					["4000", "Sales revenue"],
					["5100", "Operating expenses"],
				])
					i.add(new Option(code + " · " + title, code));
				i.value = field.startsWith("借方") ? "5100" : "1000";
			} else if (field === "証憑日" || field === "支払期日") {
				i = input("date", field === "証憑日" ? pd.value : "");
			} else if (field.endsWith("金額")) {
				i = input("number");
				i.min = "1";
				i.max = "1000000000";
				i.step = "1";
			} else i = input("text");
			i.required = !field.includes("任意");
			args.append(label(field, i));
		}
	}
	kind.onchange = fieldsForKind;
	fieldsForKind();
	form.append(fields, args, submit, msg);
	form.onsubmit = async (e) => {
		e.preventDefault();
		submit.disabled = true;
		msg.className = "";
		msg.replaceChildren();
		const vals = Array.from(args.querySelectorAll("input,select")).map((i) =>
			i.value.trim(),
		);
		const tokens =
			kind.value === "journal"
				? [vals[0], vals[1], vals[2], "D", vals[3], vals[4], "C", vals[5]]
				: vals.flatMap((v) => (v ? v.split(/\s+/) : []));
		try {
			const res = await api("/api/post", null, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify([pd.value, id.value, kind.value, ...tokens]),
			});
			const written = id.value,
				on = pd.value;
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
		} catch (err) {
			msg.className = "error";
			msg.textContent = err.message;
		} finally {
			submit.disabled = false;
		}
	};
	return [block("伝票入力", form)];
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
			const result = await readReport(reportName);
			nodes = [bar, block(reports[reportName], grid(result, reportName))];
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
	const today = new Date(),
		local = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
			.toISOString()
			.slice(0, 10);
	$("day").value = ctx.periods.at(-1) || ctx.latest || local;
	nav("overview");
} catch (e) {
	$("notice").textContent = e.message;
}
