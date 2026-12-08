// One company ledger per browser origin. Session storage holds unposted drafts.
const companyKey = "erp-lab-company-L001-v1";
let companyPosting = false,
	temporaryEvents = null;
function companyEvents() {
	if (temporaryEvents !== null) return temporaryEvents;
	return JSON.parse(localStorage.getItem(companyKey) || "[]");
}
async function prepareCompany() {
	await exclusiveBook(() => {
		if (!localRecordsAllowed) {
			temporaryEvents = [];
			return;
		}
		let legacy = [];
		try {
			legacy =
				JSON.parse(sessionStorage.getItem("erp-lab-practice-free"))?.events ||
				[];
		} catch {}
		if (sessionOnly) {
			temporaryEvents = legacy;
			return;
		}
		try {
			if (localStorage.getItem(companyKey) === null)
				localStorage.setItem(companyKey, JSON.stringify(legacy));
		} catch {
			temporaryEvents = legacy;
		}
	});
}
function nextCompanyId(events) {
	const ids = new Set(events.map((s) => s.split(" ")[1]));
	let n = events.length + 1;
	while (ids.has("FI-" + n)) n++;
	return "FI-" + n;
}
function syncCompany() {
	if (practiceMode !== "free" || companyPosting) return;
	const latest = companyEvents();
	if (eq(practiceState.events, latest)) return;
	const updated = openLedger([practiceStart, ...latest]);
	practiceLedger.free();
	practiceLedger = updated;
	practiceState.events = latest;
}
async function postCompany(build) {
	if (companyPosting) return null;
	companyPosting = true;
	try {
		return await exclusiveBook(() => {
			const events = companyEvents(),
				line = build(events);
			must(!/[\r\n#]/.test(line), "伝票は一行で入力してください。");
			const candidate = openLedger([practiceStart, ...events]);
			try {
				const result = candidate.replay(line);
				const updated =
					result === "posted 0, already posted 1" ? events : [...events, line];
				if (temporaryEvents !== null) temporaryEvents = updated;
				else localStorage.setItem(companyKey, JSON.stringify(updated));
				practiceLedger.free();
				practiceLedger = candidate;
				practiceState.events = updated;
				savePractice();
				return { line, existing: updated === events };
			} catch (e) {
				if (candidate !== practiceLedger) candidate.free();
				throw e;
			}
		});
	} finally {
		companyPosting = false;
	}
}
function markNavigation(name) {
	for (const button of document.querySelectorAll("#main-nav button")) {
		if (button.id === "nav-" + name)
			button.setAttribute("aria-current", "page");
		else button.removeAttribute("aria-current");
	}
}
const postingCodes = { ...alias, FB60: "ap-invoice", FB70: "ar-invoice" };
const reportCodes = { "F.01": "fsv", FAGLB03: "trial", ME23N: "purchases" };
const logCodes = ["SM37", "ST22", "SM13", "SM21", "SM12"];
const companyFunctions = {
	FB01: ["一般仕訳入力", ""],
	FB03: ["会計伝票照会", "会社 年度 伝票番号（例 L001 2026 0000000001）"],
	SE16H: [
		"テーブル照会",
		"表名 [列=値…]　例 ACDOCA RACCT=5100。SELECT 文も入力できます",
	],
	FBL1N: ["仕入先の未消込明細", "仕入先（省略時は全件）"],
	FBL5N: ["得意先の未消込明細", "得意先（省略時は全件）"],
	FBL3N: ["G/L 勘定明細", "勘定番号　例 1000"],
	F110: ["自動支払", "PROPOSE 仕入先 次回支払日 ／ RUN 支払案ID ／ HISTORY"],
	F150: ["督促", "PROPOSE 得意先 ／ ISSUE 督促案ID ／ HISTORY"],
	"F.01": ["財務諸表", ""],
	FAGLB03: ["G/L 勘定残高", "勘定番号（省略時は全勘定）"],
	ME23N: ["購買発注照会", "発注ID（省略時は全件）"],
	...Object.fromEntries(
		Object.entries(postingCodes).map(([c, v]) => [c, operations[v]]),
	),
	...Object.fromEntries(
		logCodes.map((c, i) => [
			c,
			[
				["ジョブログ", "ABAP ダンプ", "更新要求", "システムログ", "ロック一覧"][
					i
				],
				"QAS 訓練ログ。任意の検索語",
			],
		]),
	),
	SU53: ["権限チェック", "QAS の利用者 MIKA"],
	REPORT: [
		"元帳レポート",
		"帳票名 または YYYY-MM-DD 帳票名　例 2026-07-31 trial",
	],
	POST: [
		"業務伝票の登録",
		"YYYY-MM-DD 受付ID 操作 引数　例 2026-07-31 PO7 ME21N RIM WHEEL 4",
	],
	SELECT: ["SQL 照会", "SELECT BELNR, XBLNR FROM BKPF"],
	EXPORT: ["SQLite 帳簿を保存", ""],
	MENU: ["取引メニュー", ""],
};
function companyMessage(text) {
	$("company-message").textContent = text;
}
function workDate() {
	const date = $("company-day").value.trim();
	must(calendarDate(date), "業務日を YYYY-MM-DD で入力してください。");
	return date;
}
function activateTransaction(code) {
	const area = $("workbench").querySelector(".workspace-grid"),
		tool = $("company-tool");
	practiceState.transaction = code;
	savePractice();
	tool.replaceChildren();
	companyMessage("");
	$("company-code").value = "";
	const voucher = code === "FB01";
	area.hidden = !voucher;
	$("workbench").querySelector(".bar").hidden = !voucher;
	if (voucher) {
		renderPractice();
		if (practiceState.stage === "header" && !practiceState.draft) {
			for (const name of ["docDate", "postingDate"])
				$("wb-form-" + name).value = $("company-day").value;
		}
		return;
	}
	if (code === "MENU") {
		tool.append(element("h2", "取引を開く"));
		const choices = element("div", "");
		choices.className = "action-row";
		for (const c of ["FB01", "FB03", "SE16H", "FBL3N", "ME21N", "F110"])
			addButton(choices, c + "　" + companyFunctions[c][0], () =>
				runCompany(c),
			);
		tool.append(choices);
		$("company-code").focus();
		return;
	}
	const [label, hint] =
		companyFunctions[code] || operations[code.toLowerCase()];
	tool.append(element("h2", code + "　" + label));
	const form = element("form", "");
	form.className = "tool-input";
	const input = element("input", "");
	input.id = "company-args";
	input.autocomplete = "off";
	input.spellcheck = false;
	const caption = element("label", hint || "照会条件");
	caption.htmlFor = input.id;
	const button = element("button", "実行　↵");
	button.type = "submit";
	form.append(caption, input, button);
	tool.append(form);
	form.onsubmit = (e) => {
		e.preventDefault();
		runCompany(code + (input.value ? " " + input.value : ""), true);
	};
	const output = element("div", "");
	output.id = "company-output";
	output.className = "grid-scroll";
	output.setAttribute("aria-live", "polite");
	tool.append(output);
	input.focus();
}
function companyGrid(grid) {
	const out = $("company-output");
	out.replaceChildren();
	drawGrid(grid, out);
	if (!grid.rows.length) out.append(element("p", "該当する明細はありません。"));
}
function companyReport(name, args, date) {
	const grid = report(practiceLedger, date, name);
	if (args.length)
		grid.rows = grid.rows.filter((r) =>
			r.some((v) => String(v).toUpperCase() === args.join(" ").toUpperCase()),
		);
	companyGrid(grid);
}
async function runCompany(raw, entered = false) {
	if (practiceMode !== "free") return;
	if (companyPosting) {
		companyMessage("転記中です。処理が終わったら Enter で実行してください。");
		return;
	}
	try {
		syncCompany();
		must(
			raw.trim() && !/[\r\n]/.test(raw),
			"取引コードを一行で入力してください。",
		);
		const [first, ...args] = tokens(raw.normalize("NFKC")),
			code = first.toUpperCase().replace(/^\/N/, "") || "MENU";
		if (code === "HELP" || code === "?") {
			$("company-catalog").open = true;
			$("company-catalog").querySelector("summary").focus();
			return;
		}
		const operation =
			postingCodes[code] ||
			(Object.hasOwn(operations, code.toLowerCase())
				? code.toLowerCase()
				: null);
		must(
			Object.hasOwn(companyFunctions, code) || operation,
			"未登録の取引コードです。「機能一覧・入力例」で利用できるコードを確認してください。",
		);
		if (code === "EXPORT") {
			download(practiceLedger, "erp-L001");
			companyMessage("会社 L001 の帳簿を書き出しました。");
			return;
		}
		if (code === "FB01" && practiceState.stage === "posted") {
			practiceState.stage = "header";
			practiceState.draft = null;
		}
		if (!entered || practiceState.transaction !== code)
			activateTransaction(code);
		if (code === "MENU" || code === "FB01") return;
		companyMessage("");
		const autoList = [
			"FB03",
			"FBL1N",
			"FBL5N",
			"SE16H",
			"F110",
			"F150",
			"SU53",
			...logCodes,
			...Object.keys(reportCodes),
		];
		if (!args.length && !entered && !autoList.includes(code)) return;
		const date = workDate(),
			input = args.join(" ");
		if ($("company-args")) $("company-args").value = input;
		if (code === "SE16H" || code === "SELECT") {
			const table = (args[0] || "BKPF").toUpperCase();
			let query = code === "SELECT" ? "SELECT " + input : input;
			if (code === "SE16H" && ["BKPF", "ACDOCA"].includes(table)) {
				const columns = sql(
					practiceLedger,
					"SELECT * FROM " + table + " LIMIT 0",
				).columns;
				const filters = args.slice(1).map((condition) => {
					const m = condition.match(/^([a-z0-9_]+)=(.+)$/i);
					must(
						m && columns.includes(m[1].toUpperCase()),
						"抽出条件は表示列名=値で指定します。例 RACCT=5100",
					);
					return m[1].toUpperCase() + "='" + m[2].replaceAll("'", "''") + "'";
				});
				query =
					"SELECT * FROM " +
					table +
					(filters.length ? " WHERE " + filters.join(" AND ") : "") +
					" LIMIT 100";
			}
			must(
				/^(SELECT|WITH)\s/i.test(query),
				"テーブル BKPF・ACDOCA または SELECT 文を入力してください。",
			);
			companyGrid(sql(practiceLedger, query));
			return;
		}
		if (code === "FB03") {
			if (!args.length) {
				companyGrid(
					sql(
						practiceLedger,
						"SELECT BUKRS,GJAHR,BELNR,XBLNR FROM BKPF ORDER BY BELNR DESC LIMIT 100",
					),
				);
				for (const row of $("company-output").querySelectorAll("tbody tr")) {
					const [company, year, number] = Array.from(
						row.cells,
						(c) => c.textContent,
					);
					row.cells[2].replaceChildren();
					addButton(row.cells[2], number, () =>
						runCompany("FB03 " + [company, year, number].join(" ")),
					);
				}
				return;
			}
			if (args.length === 1) args.unshift("L001", date.slice(0, 4));
			must(
				args.length === 3 &&
					args[0].toUpperCase() === "L001" &&
					/^\d{4}$/.test(args[1]) &&
					/^\d{1,10}$/.test(args[2]),
				"会社 L001、会計年度、伝票番号を順に指定してください。",
			);
			const number = args[2].padStart(10, "0");
			const g = sql(
				practiceLedger,
				"SELECT LAB_ID,XBLNR FROM BKPF WHERE GJAHR='" +
					args[1] +
					"' AND BELNR='" +
					number +
					"'",
			);
			must(
				g.rows.length === 1,
				"会社・年度・番号に一致する会計伝票がありません。",
			);
			companyGrid(captureDoc(g.rows[0][0], practiceLedger));
			companyMessage(
				"L001　" + args[1] + "　" + number + "　参照 " + g.rows[0][1],
			);
			return;
		}
		if (code === "FBL3N") {
			must(/^\d{4}$/.test(input), "G/L 勘定を指定してください。例 1000");
			companyGrid(
				JSON.parse(
					practiceLedger.query(
						"/api/account",
						new URLSearchParams({ day: date, code: input }).toString(),
					),
				),
			);
			return;
		}
		if (["FBL1N", "FBL5N"].includes(code)) {
			const grid = report(practiceLedger, date, "open");
			grid.rows = grid.rows.filter(
				(r) =>
					r[grid.columns.indexOf("account")] ===
						(code === "FBL1N" ? "2000" : "1100") &&
					(!input ||
						r[grid.columns.indexOf("party")].toUpperCase() ===
							input.toUpperCase()),
			);
			companyGrid(grid);
			return;
		}
		if (logCodes.includes(code)) {
			const l = basisLogbook(saved.seed).logs[code];
			companyGrid({
				columns: l.cols,
				rows: l.rows.filter((r) =>
					r.join(" ").toUpperCase().includes(input.toUpperCase()),
				),
			});
			companyMessage("QAS 訓練システムの証跡");
			return;
		}
		if (code === "SU53") {
			companyGrid({
				columns: ["QAS 利用者", "会社", "活動", "結果"],
				rows:
					!input || input.toUpperCase() === "MIKA"
						? [["MIKA", "L001", "01", "直前の伝票作成を拒否"]]
						: [],
			});
			return;
		}
		if (Object.hasOwn(reportCodes, code)) {
			companyReport(reportCodes[code], args, date);
			return;
		}
		if (code === "REPORT") {
			const [d, name] = args.length === 2 ? args : [date, args[0]];
			must(
				name && calendarDate(d),
				"REPORT [YYYY-MM-DD] 帳票名 と入力してください。",
			);
			companyReport(name, [], d);
			return;
		}
		let verb = operation,
			fields = args,
			on = date,
			id;
		if (code === "F110" || code === "F150") {
			const [act = "HISTORY", ...rest] = args;
			fields = rest;
			if (act.toUpperCase() === "HISTORY") {
				companyReport(
					code === "F110" ? "payment-history" : "dunning-history",
					[],
					date,
				);
				return;
			}
			verb = (
				code === "F110"
					? { PROPOSE: "pay-propose", RUN: "pay-run" }
					: { PROPOSE: "dun-propose", ISSUE: "dun-notice" }
			)[act.toUpperCase()];
		} else if (code === "POST") {
			const [d, ref, op, ...rest] = args;
			must(
				calendarDate(d) && ref && op,
				"POST 日付 受付ID 操作 引数 を入力してください。",
			);
			on = d;
			id = ref;
			verb = postingCodes[op.toUpperCase()] || op.toLowerCase();
			fields = rest;
		}
		must(
			Object.hasOwn(operations, verb),
			"対象の操作と引数を確認してください。",
		);
		must(
			on >= practiceStart.slice(0, 10),
			"会社の開始日 2026-07-01 以降を指定してください。",
		);
		const accepted = await postCompany((events) =>
			[on, id || nextCompanyId(events), verb, ...fields].join(" "),
		);
		if (!accepted) return;
		const event = splitEvent(accepted.line);
		companyMessage(
			(accepted.existing ? "登録済み　" : "登録しました　") +
				event.date +
				"　" +
				event.id +
				"　" +
				operations[verb][0],
		);
		$("wb-asof").value = on;
		showPracticeReport("docs");
		companyGrid(captureDoc(event.id, practiceLedger));
		playDeskSound("posted");
	} catch (e) {
		companyMessage(e.message || String(e));
	}
}
function initCompany() {
	$("main-nav").hidden = false;
	$("company-store").textContent =
		temporaryEvents === null
			? "会社帳簿 · このブラウザに保存"
			: "会社帳簿 · このタブのメモリに保存";
	$("nav-system").onclick = () => {
		if (!companyPosting && !busy) openWorkbench("free");
	};
	$("nav-guide").onclick = () => {
		if (!companyPosting && !busy) openWorkbench("guide");
	};
	$("nav-course").onclick = () => {
		if (companyPosting || busy) return;
		leavePractice();
		const url = new URL(location.href);
		url.searchParams.delete("station");
		url.searchParams.set("mode", "course");
		history.replaceState(null, "", url);
		home();
	};
	document.addEventListener("keydown", (e) => {
		if (
			practiceMode === "free" &&
			!$("term-dialog").open &&
			!e.isComposing &&
			(e.ctrlKey || e.metaKey) &&
			e.key.toLowerCase() === "k"
		) {
			e.preventDefault();
			$("company-code").focus();
			$("company-code").select();
		}
	});
	$("company-command").onsubmit = (e) => {
		e.preventDefault();
		runCompany($("company-code").value);
	};
	$("company-day").onchange = () => {
		if (calendarDate($("company-day").value)) {
			practiceState.workDay = $("company-day").value;
			savePractice();
		}
	};
	const list = $("company-list");
	for (const [title, entries] of [
		["取引コード・照会", Object.entries(companyFunctions)],
		["業務操作", Object.entries(operations)],
	]) {
		const group = element("details", "");
		group.append(element("summary", title + "　" + entries.length + " 件"));
		list.append(group);
		for (const [code, [label, syntax]] of entries) {
			const line = element("div", "");
			addButton(line, code, () => {
				runCompany(code);
				$("company-catalog").open = false;
			});
			line.append(
				document.createTextNode(
					"　" + label + (syntax ? "　·　" + syntax : ""),
				),
			);
			group.append(line);
		}
	}
	window.addEventListener("storage", (e) => {
		if (e.key === companyKey && practiceMode === "free" && !companyPosting) {
			syncCompany();
			showPracticeReport("docs");
			$("company-store").textContent = "会社帳簿 · 別タブからの更新を反映済み";
		}
	});
}
