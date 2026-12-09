// Every company owns its SQLite ledger. Only posted events are shared across tabs.
const companies = {
	L001: { name: "工場子会社", opening: 100000 },
	H001: { name: "親会社", opening: 30000 },
};
let companyCode = new URL(location.href).searchParams.get("company");
if (!Object.hasOwn(companies, companyCode)) companyCode = "L001";
const committedBooks = {};
const legacyProblems = {};
let companyStore,
	companyChannel,
	companyCommand = 0,
	companyPosting = false,
	temporaryEvents = null;
function companyKey(code = companyCode) {
	return "erp-lab-company-" + code + "-v1";
}
// Earlier games stored a whole array in Web Storage. Its per-tab snapshot can
// lag behind a completed write in Firefox. Import any new legacy entries, but
// always retain the order and contents of the committed IndexedDB journal.
function mergedCompanyEvents(committed, legacy) {
	const known = new Set(committed);
	return committed.concat(legacy.filter((line) => !known.has(line)));
}
function companyEvents(code = companyCode) {
	return (temporaryEvents || committedBooks)[code] || [];
}
function accessCompanyBooks(
	codes,
	change,
	initialPlant = [],
	readRegisters = [],
) {
	return new Promise((resolve, reject) => {
		const tx = companyStore.transaction("companies", "readwrite");
		const store = tx.objectStore("companies");
		const results = {},
			problems = {};
		const registers = {};
		for (const key of readRegisters) {
			const req = store.get(key);
			req.onsuccess = () => {
				registers[key] = req.result || [];
			};
		}
		let failure;
		for (const code of codes) {
			const req = store.get(code);
			req.onsuccess = () => {
				try {
					const previous = req.result || [];
					let mirror;
					try {
						mirror = localStorage.getItem(companyKey(code));
					} catch {}
					let current = previous;
					try {
						const legacy = mirror
							? JSON.parse(mirror)
							: code === "L001"
								? initialPlant
								: [];
						const merged = mergedCompanyEvents(previous, legacy);
						if (merged.length !== previous.length)
							companyLedger(code, merged).free();
						current = merged;
					} catch (e) {
						// A running older tab can assign a document ID already committed
						// here. Retain its exact snapshot for review without replacing it.
						problems[code] = {
							raw: mirror ?? JSON.stringify(initialPlant),
							message: e.message || String(e),
						};
					}
					const updated = change ? change(current) : current;
					results[code] = updated;
					if (updated.length !== previous.length) store.put(updated, code);
				} catch (e) {
					failure = e;
					tx.abort();
				}
			};
		}
		tx.onabort = () =>
			reject(failure || tx.error || Error("会社帳簿を保存できませんでした。"));
		tx.oncomplete = () => {
			Object.assign(committedBooks, results);
			for (const code of codes) legacyProblems[code] = problems[code];
			if (codes.includes(companyCode)) showCompanyLegacy();
			resolve({ ...results, ...registers });
		};
	});
}
function showCompanyLegacy() {
	const panel = $("company-legacy"),
		issue = legacyProblems[companyCode];
	panel.hidden = !issue;
	if (!issue) return;
	panel.querySelector("p").textContent =
		companyCode +
		"　旧版の伝票を統合できません。現在の帳簿を開いています。旧版の入力内容を保存して照合してください。" +
		issue.message;
	panel.querySelector("button").onclick = () => {
		const url = URL.createObjectURL(
			new Blob([issue.raw], { type: "application/json" }),
		);
		const link = element("a", "");
		link.href = url;
		link.download = "erp-" + companyCode + "-legacy.json";
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	};
}
function companyLedger(code, events = companyEvents(code)) {
	return openLedger(
		["2026-07-01 CAPITAL capital " + companies[code].opening, ...events],
		code,
	);
}
async function prepareCompany() {
	await exclusiveBook(async () => {
		if (!localRecordsAllowed) {
			temporaryEvents = {};
			return;
		}
		let legacy = [];
		try {
			legacy =
				JSON.parse(sessionStorage.getItem("erp-lab-practice-free"))?.events ||
				[];
		} catch {}
		try {
			companyStore = await new Promise((resolve, reject) => {
				const request = indexedDB.open("erp-lab-company-books", 1);
				request.onupgradeneeded = () =>
					request.result.createObjectStore("companies");
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
		} catch {
			try {
				useTabCompanyRecords(legacy);
			} catch {
				temporaryEvents = { L001: legacy };
			}
			return;
		}
		await accessCompanyBooks(Object.keys(companies), null, legacy);
	});
}
function useTabCompanyRecords(legacy = []) {
	const copy = { L001: legacy };
	if (localRecordsAllowed) {
		for (const code of Object.keys(companies)) {
			const stored = localStorage.getItem(companyKey(code));
			if (stored !== null) copy[code] = JSON.parse(stored);
		}
	}
	temporaryEvents = copy;
}
function switchCompany(code) {
	must(
		Object.hasOwn(companies, code),
		"会社コードは L001（工場子会社）または H001（親会社）です。",
	);
	if (companyPosting) {
		$("company-select").value = companyCode;
		return;
	}
	companyCode = code;
	openWorkbench("free");
	companyMessage(code + "　" + companies[code].name + " の帳簿を開きました。");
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
	const updated = companyLedger(companyCode, latest);
	practiceLedger.free();
	practiceLedger = updated;
	practiceState.events = latest;
}
async function postCompany(build) {
	if (companyPosting) return null;
	companyPosting = true;
	let candidate;
	try {
		return await exclusiveBook(async () => {
			let line, existing;
			const code = companyCode;
			const apply = (events) => {
				candidate = companyLedger(code, events);
				line = build(events, candidate);
				must(!/[\r\n#]/.test(line), "伝票は一行で入力してください。");
				existing = candidate.replay(line) === "posted 0, already posted 1";
				return existing ? events : [...events, line];
			};
			let updated;
			if (temporaryEvents !== null) {
				updated = apply(companyEvents(code));
				temporaryEvents[code] = updated;
			} else {
				updated = (await accessCompanyBooks([code], apply))[code];
				// Older tabs consume this mirror and its storage notification.
				let mirrored = false;
				if (!legacyProblems[code]) {
					try {
						localStorage.setItem(companyKey(code), JSON.stringify(updated));
						mirrored = true;
					} catch {}
				}
				if (!mirrored) companyChannel?.postMessage(code);
			}
			practiceLedger.free();
			practiceLedger = candidate;
			candidate = null;
			practiceState.events = updated;
			savePractice();
			return { line, existing };
		});
	} finally {
		candidate?.free();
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
const postingCodes = alias;
const logCodes = ["SM37", "ST22", "SM13", "SM21", "SM12"];
const menuCodes = ["FB01", "FB03", "SE16H", "FBL3N", "ME21N", "F110", "POOL"];
const transportCodes = ["SE09", "SE10", "STMS"];
const companyFunctions = {
	F2332: [
		"Cash Flow Analyzer",
		"[基準日] [予測末日] [留保額] [L001|H001|GROUP] [FORECAST|POSITION|ACTUAL] [実績開始日]",
	],
	F0735: ["Check Cash Flow Items", "資金明細・確度区分と原伝票"],
	SE09: ["移送オーガナイザ", "[依頼番号]"],
	SE10: ["移送オーガナイザ", "[依頼番号]"],
	STMS: ["移送管理システム", "[QAS] [依頼番号]"],
	F1240: ["Application Jobs", "業務ジョブの実行履歴・ログ・結果"],
	SP01: ["スプール依頼の照会", "帳票番号（省略時は一覧）"],
	SM36: ["バックグラウンドジョブの定義", "開始条件、プログラム、バリアント"],
	SM51: ["ABAP インスタンス一覧", "QAS の稼働サーバとサービス"],
	SM50: ["ワークプロセスの照会", "[インスタンス]"],
	SM66: ["全インスタンスのワークプロセス", ""],
	F1520: [
		"Reprocess Bank Statement Items",
		"照合日（YYYY-MM-DD）と銀行明細ID。省略時は業務日",
	],
	FF_5: ["電子銀行明細の取込", "camt.053.001.08 の XML ファイル"],
	F1680: ["Manage Incoming Payment Files", "銀行明細 XML の取込"],
	F6388: [
		"Bank Statement Monitor",
		"照会基準日 [明細表の期末日]（YYYY-MM-DD）",
	],
	F1564: ["Manage Bank Statements", "照会基準日 [取込伝票ID]"],
	F5175: ["Manage Bank Account Balances", "取込の照会日 [明細の期末日]"],
	F5380: ["Short-Term Cash Positioning", "照会日 [プロファイルID]"],
	F5399: ["Define Cash Position Profiles", "[プロファイルID]"],
	BANK: ["会社の銀行照合表", "基準日（省略時は業務日）"],
	COMPANY: [
		"会社帳簿を切り替える",
		"会社コード L001（工場子会社）または H001（親会社）",
	],
	F111: ["支払依頼の支払実行", "依頼番号（省略時は一覧）"],
	F0691: ["銀行振替の支払依頼", "依頼番号（省略すると一覧と新規入力）"],
	F3266A: ["資金プール契約台帳", "基準日（YYYY-MM-DD、省略時は業務日）"],
	F3265: ["資金集中の振替案", "基準日（YYYY-MM-DD、省略時は業務日）"],
	POOL: ["会社間貸借の照合", "基準日（省略時は業務日）"],
	FB01: ["一般仕訳入力", ""],
	FB03: [
		"会計伝票照会",
		"会社 年度 伝票番号（選択中の会社・業務日の年度なら伝票番号だけで照会できます）",
	],
	SE16H: [
		"テーブル照会",
		"表名 [列=値…]　例 ACDOCA RACCT=5100。SELECT 文も入力できます",
	],
	FBL1N: ["仕入先明細", "仕入先 状態 基準日"],
	F2547A: ["仕訳の申請・再申請", "[申請番号]"],
	MR11: ["GR/IR 差額の検討と整備", "[発注番号]"],
	MR11SHOW: ["GR/IR 整備伝票の照会と取消", "[整備伝票]"],
	ZPOOL_INT: ["会社間貸借の利率・未収未払利息・決済", "[元の貸借伝票]"],
	F2293: ["転記期間と締め履歴を照会", "[転記日 [照会の基準日]]"],
	F2729: ["仕訳の審査結果（送信箱）", "[申請番号]"],
	F2728: ["仕訳の審査（受信箱）", "[申請番号]"],
	F0712: ["Manage Supplier Line Items", "仕入先 状態 基準日"],
	F0711: ["Manage Customer Line Items", "得意先 状態 基準日"],
	FBL5N: ["得意先明細", "得意先 状態 基準日"],
	FBL3N: [
		"G/L 勘定明細",
		"勘定 [ALL|OPEN|CLEARED] [基準日または開始..終了] [元帳] [発注]",
	],
	F2217: [
		"Display Line Items in General Ledger",
		"勘定 [状態] [基準日または開始..終了] [元帳] [発注]",
	],
	"F.13": ["自動消込（GR/IR）", "[発注番号]"],
	F0770: ["自動支払の照会", "支払案ID（全件は *）、基準日"],
	F6782: ["自動支払の選定ログ", "支払案ID（全件は *）、基準日"],
	F110: [
		"自動支払",
		"PROPOSE 仕入先 次回支払日 ／ RUN 支払案ID ／ HISTORY [支払案ID|*] [基準日]",
	],
	F150: ["督促", "PROPOSE 得意先 ／ ISSUE 督促案ID ／ HISTORY"],
	"F.01": ["財務諸表", "[報告日] [比較日] [報告元帳] [比較元帳] [表示項目]"],
	F0708: [
		"Balance Sheet/Income Statement",
		"[報告日] [比較日] [元帳] [比較元帳] [表示項目]",
	],
	W0161: ["多次元財務諸表", "[報告日] [比較日] [元帳] [比較元帳] [表示項目]"],
	FAGLB03: ["G/L 勘定残高", "[勘定|*] [基準日] [0L|MG]"],
	F0707A: ["Display G/L Account Balances", "[勘定|*] [基準日] [0L|MG]"],
	ME23N: ["購買発注照会", "[発注番号|*] [基準日 YYYY-MM-DD]"],
	...Object.fromEntries(
		Object.entries(postingCodes).map(([c, v]) => [c, operations[v]]),
	),
	FBRA: ["消込の取消", "取引先の消込伝票 ／ G/L 消込伝票 取消根拠"],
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
	SU53: ["直近の権限エラー", "[QAS 利用者]"],
	SU56: ["利用者の権限バッファ", "[QAS 利用者]"],
	ZFI_AUTH: [
		"QAS 伝票操作の権限を検算",
		"[利用者 [FB01|FB02|FB03 会社コード]]",
	],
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
	$("company-receipt").hidden = true;
	$("company-message").textContent = text;
}
function workDate() {
	const date = $("company-day").value.trim();
	must(calendarDate(date), "業務日を YYYY-MM-DD で入力してください。");
	return date;
}
function activateTransaction(
	code,
	args = "",
	previousInput = $("company-code").value,
) {
	rememberCommand(code);
	const area = $("workbench").querySelector(".workspace-grid"),
		tool = $("company-tool");
	practiceState.transaction = code;
	savePractice();
	tool.replaceChildren();
	companyMessage("");
	if ($("company-code").value === previousInput) $("company-code").value = "";
	const voucher = code === "FB01";
	area.hidden = !voucher;
	$("workbench").querySelector(".bar").hidden = !voucher;
	if (voucher) {
		renderPractice();
		return;
	}
	if (code === "MENU") {
		const introduction = element(
			"p",
			"ここは自転車を組み立てる工場の練習用システムです。",
		);
		introduction.append(" ");
		addButton(introduction, "この工場で何をするの？", () =>
			openWorkbench("guide"),
		);
		tool.append(introduction);
		tool.append(element("h2", "取引を開く"));
		const choices = element("div", "");
		choices.className = "action-row";
		for (const c of menuCodes)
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
	if (
		Object.hasOwn(partnerAccounts, code) ||
		balanceCodes.includes(code) ||
		statementCodes.includes(code) ||
		glListCodes.includes(code) ||
		code === "F.13" ||
		[
			"ME23N",
			"F0770",
			"F6782",
			"MR11",
			"MR11SHOW",
			"ZPOOL_INT",
			"F2293",
			"F2547A",
			"F2728",
			"F2729",
			...qasViews,
		].includes(code)
	) {
		const output = element("div", "");
		output.id = "company-output";
		tool.append(output);
		return;
	}
	if (
		[
			"SM36",
			"SM37",
			"SP01",
			"F1240",
			...transportCodes,
			...cashFlowCodes,
			"F5175",
			"F5380",
			"F5399",
		].includes(code)
	) {
		const output = element("div", "");
		output.id = "company-output";
		tool.append(output);
		return;
	}
	if (code === "FF_5" || code === "F1680") {
		bankImportForm(tool);
		return;
	}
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
function focusPoolButton(key, preventScroll) {
	const target = Array.from(
		$("company-output").querySelectorAll("[data-pool-focus]"),
	).find((button) => button.dataset.poolFocus === key);
	target?.focus({ preventScroll });
}
function poolDetailButton(cell, code, asOf, doc) {
	const origin = companyCode;
	const key = JSON.stringify([code, doc ?? null]);
	const button = addButton(cell, doc ?? "開く", async () => {
		switchCompany(code);
		let command = "BANK " + asOf;
		if (doc) {
			const header = sql(
				practiceLedger,
				"SELECT GJAHR,BELNR FROM BKPF WHERE LAB_ID='" +
					doc.replaceAll("'", "''") +
					"'",
			).rows[0];
			if (!header) return;
			command = "FB03 " + [code, ...header].join(" ");
		}
		const opening = runCompany(command);
		const request = companyCommand;
		await opening;
		if (
			request !== companyCommand ||
			practiceMode !== "free" ||
			companyCode !== code
		)
			return;
		const back = addButton(
			$("company-tool"),
			"← " + asOf + " の会社間照合に戻る",
			async () => {
				switchCompany(origin);
				await runCompany("POOL " + asOf);
				focusPoolButton(key, false);
			},
		);
		$("company-output").before(back);
		back.focus();
	});
	button.dataset.poolFocus = key;
	if (!doc) button.setAttribute("aria-label", code + " の銀行照合表");
}
function drawPoolTransfer(
	target,
	asOf,
	{ ref, lender, borrower, asset, liability, notice },
) {
	const table = element("table", "");
	table.className = "pool-transfer";
	const caption = table.createCaption();
	const heading = element("div", "");
	heading.className = "pool-heading";
	const matched = notice ? "利息一致" : "元本一致";
	let status = matched;
	if (!asset) status = "貸手の伝票を確認";
	else if (!liability) status = "借手の伝票を確認";
	else if (notice && asset.interval !== liability.interval)
		status = "計算期間に差異";
	else if (asset.original !== liability.original)
		status = notice ? "計上利息に差異" : "当初元本に差異";
	else if (asset.outstanding !== liability.outstanding)
		status = notice ? "未決済利息に差異" : "残元本に差異";
	const verdict = element("strong", status);
	verdict.className = status === matched ? "pool-match" : "pool-review";
	heading.append(
		element(
			"span",
			"原振替参照 " + ref + (notice ? " ／ 利息通知 " + notice : ""),
		),
		verdict,
	);
	caption.append(heading);
	const header = table.createTHead().insertRow();
	for (const label of ["項目", "貸手 " + lender, "借手 " + borrower]) {
		const cell = element("th", label);
		cell.scope = "col";
		header.append(cell);
	}
	const body = table.createTBody();
	const fields = notice
		? [
				["doc", "利息伝票"],
				["interval", "開始日 ～ 終了日未満"],
				["original", "計上利息"],
				["settled", "決済額"],
				["outstanding", "未決済利息"],
			]
		: [
				["doc", "元伝票"],
				["original", "当初元本"],
				["outstanding", "残元本"],
			];
	for (const [key, label] of fields) {
		const row = body.insertRow();
		const name = element("th", label);
		name.scope = "row";
		row.append(name);
		for (const [code, side] of [
			[lender, asset],
			[borrower, liability],
		]) {
			const cell = row.insertCell();
			if (!side) cell.textContent = "—";
			else if (key === "doc") poolDetailButton(cell, code, asOf, side.doc);
			else
				cell.textContent =
					key === "interval"
						? side.interval
						: BigInt(side[key]).toLocaleString("ja-JP");
		}
	}
	target.append(table);
}
async function showCompanyPool(asOf) {
	const output = $("company-output");
	output.dataset.asOf = asOf;
	// Snapshot both legal entities in the same transaction as the posting journal.
	const codes = Object.keys(companies);
	const books = companyStore
		? await accessCompanyBooks(codes)
		: temporaryEvents;
	const snapshots = codes.map((code) => [code, books[code] || []]);
	if (
		output !== $("company-output") ||
		practiceMode !== "free" ||
		output.dataset.asOf !== asOf
	)
		return;
	const loans = new Map(),
		interest = new Map(),
		summary = [];
	for (const [code, events] of snapshots) {
		const ledger = companyLedger(code, events);
		try {
			const trial = report(ledger, asOf, "trial").rows.find(
				(r) => r[0] === "1000",
			);
			summary.push([
				code,
				companies[code].name,
				trial
					? (BigInt(trial[4]) - BigInt(trial[5])).toLocaleString("ja-JP")
					: "0",
			]);
			for (const [doc, kind, party, ref, original, , outstanding] of report(
				ledger,
				asOf,
				"pool-loans",
			).rows) {
				const other =
					party === "HQ" ? "H001" : party === "PLANT" ? "L001" : party;
				if (!Object.hasOwn(companies, other) || code === other) continue;
				const lend = kind === "pool-lend",
					lender = lend ? code : other,
					borrower = lend ? other : code;
				const key = [lender, borrower, ref].join("/");
				const pair = loans.get(key) || { lender, borrower, ref };
				pair[lend ? "asset" : "liability"] = { doc, original, outstanding };
				loans.set(key, pair);
			}
			for (const row of reportRows(ledger, asOf, "pool-interest")) {
				const other =
					row.counterparty === "HQ"
						? "H001"
						: row.counterparty === "PLANT"
							? "L001"
							: row.counterparty;
				if (!Object.hasOwn(companies, other) || code === other) continue;
				const lend = row.side === "receivable",
					lender = lend ? code : other,
					borrower = lend ? other : code;
				const key = [lender, borrower, row.loan_reference, row.notice].join(
					"/",
				);
				const pair = interest.get(key) || {
					ref: row.loan_reference,
					notice: row.notice,
					lender,
					borrower,
				};
				pair[lend ? "asset" : "liability"] = {
					doc: row.doc,
					interval: row.first_day + " ～ " + row.until_day,
					original: row.interest_JPY,
					settled: row.settled_JPY,
					outstanding: row.outstanding_interest_JPY,
				};
				interest.set(key, pair);
			}
		} finally {
			ledger.free();
		}
	}
	companyMessage(
		companyCode +
			"　" +
			companies[companyCode].name +
			"　" +
			asOf +
			" 現在　会社間貸借の照合",
	);
	const focusKey = output.contains(document.activeElement)
		? document.activeElement.dataset.poolFocus
		: null;
	output.replaceChildren(element("h3", "会社別の預金残高"));
	const bankTable = element("table", "");
	bankTable.className = "pool-bank";
	const header = bankTable.createTHead().insertRow();
	for (const label of ["会社", "預金 JPY", "銀行照合表"])
		header.append(element("th", label));
	const body = bankTable.createTBody();
	for (const [code, name, total] of summary) {
		const row = body.insertRow();
		row.insertCell().append(element("b", code), element("span", name));
		row.insertCell().textContent = total;
		poolDetailButton(row.insertCell(), code, asOf);
	}
	const title = element("h3", "");
	title.append(termLink("資金集中", "cash-pooling"), "の会社間元本（JPY）");
	output.append(bankTable);
	addButton(output, "同じ基準日で振替案を作る", () =>
		runCompany("F3265 " + asOf),
	);
	output.append(title);
	if (!loans.size) {
		output.append(
			element("p", "この基準日までに L001・H001 間の貸借伝票はありません。"),
		);
	} else {
		const contracts = element("div", "");
		contracts.className = "pool-contracts";
		for (const loan of loans.values()) drawPoolTransfer(contracts, asOf, loan);
		output.append(contracts);
	}
	if (interest.size) {
		output.append(element("h3", "会社間利息（JPY）"));
		for (const pair of interest.values()) drawPoolTransfer(output, asOf, pair);
	}
	addButton(output, "利率・未収未払利息を照会", () => runCompany("ZPOOL_INT"));
	if (focusKey) focusPoolButton(focusKey, true);
}
async function runCompany(raw, entered = false, proposal = null) {
	if (practiceMode !== "free") return;
	if (companyPosting) {
		companyMessage("転記中です。処理が終わったら Enter で実行してください。");
		return;
	}
	const request = ++companyCommand;
	const state = practiceState;
	const previousInput = $("company-code").value;
	$("company-shell").setAttribute("aria-busy", "true");
	try {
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
		if (code === "COMPANY" && args.length) {
			must(args.length === 1, "COMPANY に会社コードを一つ指定してください。");
			switchCompany(args[0].toUpperCase());
			return;
		}
		// A just-opened tab or a full Web Storage mirror must still read the
		// committed book. POOL reads both companies in a single transaction.
		if (
			companyStore &&
			!operation &&
			!["F0691", "F3266A", "F3265", "POOL", "POST", "MENU", "FB01"].includes(
				code,
			)
		) {
			await accessCompanyBooks([companyCode]);
			if (
				request !== companyCommand ||
				practiceState !== state ||
				practiceMode !== "free"
			)
				return;
		}
		syncCompany();
		if (code === "EXPORT") {
			download(practiceLedger, "erp-" + companyCode);
			companyMessage("会社 " + companyCode + " の帳簿を書き出しました。");
			return;
		}
		if (code === "FB01" && practiceState.stage === "posted") {
			practiceState.stage = "header";
			practiceState.draft = null;
		}
		if (code === "F2293")
			must(
				args.length <= 2 && args.every(calendarDate),
				"F2293 転記日 照会の基準日 の順に YYYY-MM-DD で指定してください。",
			);
		const forecastScope = cashFlowCodes.includes(code) ? cashScope(args) : null;
		const partnerScope = Object.hasOwn(partnerAccounts, code)
			? partnerSelection(args, workDate())
			: null;
		if (!entered || practiceState.transaction !== code)
			activateTransaction(code, args.join(" "), previousInput);
		if (code === "FF_5" || code === "F1680") {
			must(!args.length, "画面で教材例または XML ファイルを選択してください。");
			return;
		}
		if (code === "MENU" || code === "FB01") return;
		if (forecastScope) {
			const scope = forecastScope;
			if (code === "F0735" && !args.length) {
				practiceState.cashFlowFilter = {};
				practiceState.cashReturn = null;
			}
			practiceState.cashScope = scope;
			savePractice();
			await cashFlowDesk($("company-output"), code, scope);
			return;
		}
		if (transportCodes.includes(code)) {
			const ids = code === "STMS" && args[0] === "QAS" ? args.slice(1) : args;
			must(
				ids.length === 0 || (ids.length === 1 && /^DEVK\d{6}$/.test(ids[0])),
				code === "STMS"
					? "STMS QAS と任意の依頼番号で検証機のキューを開きます。"
					: code + " に続けて任意の依頼番号を入力してください。",
			);
			await transportDesk($("company-output"), code, ids[0] || "");
			return;
		}
		if (code === "SP01") {
			must(
				!args.length || (args.length === 1 && /^\d{10}$/.test(args[0])),
				"SP01 または SP01 と10桁のスプール依頼番号で照会してください。",
			);
			practiceState.spoolId = args[0] || "";
			savePractice();
			await spoolDesk($("company-output"), practiceState.spoolId);
			return;
		}
		if (["SM36", "SM37", "F1240"].includes(code)) {
			must(code === "SM37" || !args.length, code + " で画面を開いてください。");
			if (code === "SM37") {
				practiceState.jobFilter = args.join(" ");
				savePractice();
			}
			await scheduledDesk($("company-output"), code, args.join(" "));
			return;
		}
		companyMessage("");
		const autoList = [
			"ME23N",
			"F111",
			"F0691",
			"F3266A",
			"F3265",
			"F1520",
			"F1564",
			"F5175",
			"F5380",
			"F5399",
			"F6388",
			"BANK",
			"POOL",
			"FB03",
			...Object.keys(partnerAccounts),
			"F2547A",
			"F2728",
			"F2729",
			"F2293",
			"MR11",
			"MR11SHOW",
			"ZPOOL_INT",
			"SE16H",
			"F110",
			"F0770",
			"F6782",
			"F150",
			...qasViews,
			"F1240",
			...instanceCodes,
			...logCodes,
			...statementCodes,
			...glListCodes,
			"F.13",
			...balanceCodes,
		];
		if (!args.length && !entered && !autoList.includes(code)) return;
		const date = workDate(),
			input = args.join(" ");
		if ($("company-args")) $("company-args").value = input;
		if (code === "F111") {
			must(
				args.length <= 1 && (!input || /^PR-\d{6,}$/i.test(input)),
				"F111 または F111 PR-000001 の形式で入力してください。",
			);
			await showTransferPayments($("company-output"), canon(input));
			return;
		}
		if (code === "F0691") {
			must(
				args.length <= 1 && (!input || /^PR-\d{6,}$/i.test(input)),
				"F0691 または F0691 PR-000001 の形式で入力してください。",
			);
			const rows = await deskRegister(transferRegisterKey);
			if (
				request !== companyCommand ||
				state !== practiceState ||
				practiceMode !== "free"
			)
				return;
			showTransferDesk(
				$("company-output"),
				rows,
				input.toUpperCase(),
				proposal,
			);
			return;
		}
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
			if (args.length === 1) args.unshift(companyCode, date.slice(0, 4));
			must(
				args.length === 3 &&
					args[0].toUpperCase() === companyCode &&
					/^\d{4}$/.test(args[1]) &&
					/^\d{1,10}$/.test(args[2]),
				"選択中の会社 " +
					companyCode +
					"、会計年度、伝票番号を順に指定してください。",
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
			const entry = journalEntry(practiceLedger, g.rows[0][0], "9999-12-31");
			$("company-output").replaceChildren();
			drawJournalEntry($("company-output"), entry);
			companyMessage(
				companyCode + "　" + args[1] + "　" + number + "　参照 " + g.rows[0][1],
			);
			return;
		}
		if (code === "F1520") {
			const [asOf = date, item] = args;
			must(
				args.length <= 2 && calendarDate(asOf),
				"F1520 [YYYY-MM-DD] [銀行明細ID] と入力してください。",
			);
			practiceState.reportDate = asOf;
			practiceState.bankItem = item || "";
			savePractice();
			openBankWorklist($("company-output"), asOf, item);
			return;
		}
		if (code === "F6388") {
			const [asOf = date, closingDay = asOf] = args;
			must(
				args.length <= 2 && calendarDate(asOf) && calendarDate(closingDay),
				"F6388 照会基準日 [期末日] と入力してください。",
			);
			const remember = (day) => {
				practiceState.reportDate = asOf;
				practiceState.monitorDay = day;
				savePractice();
			};
			showBankMonitor(
				$("company-output"),
				practiceLedger,
				companyCode,
				asOf,
				closingDay,
				remember,
			);
			remember(closingDay);
			return;
		}
		if (code === "F5399") {
			must(
				args.length <= 1 &&
					(!args.length || /^[A-Z][A-Z0-9]{0,15}$/i.test(args[0])),
				"F5399 [プロファイルID] と入力してください。",
			);
			await profileEditor($("company-output"), canon(args[0] || ""));
			return;
		}
		if (code === "F5380") {
			const [asOf = date, profile = "EOD"] = args;
			const target = $("company-output");
			const profiles = cashProfiles(await deskRegister(cashProfileKey));
			if (!target?.isConnected || request !== companyCommand) return;
			must(
				args.length <= 2 && calendarDate(asOf) && profiles.has(canon(profile)),
				"F5380 照会日 [登録済みプロファイルID] の順で入力してください。",
			);
			practiceState.reportDate = asOf;
			practiceState.cashPositionProfile = canon(profile);
			savePractice();
			cashPositionDesk(
				target,
				() => practiceLedger,
				asOf,
				canon(profile),
				null,
				profiles,
			);
			return;
		}
		if (code === "F5175") {
			const [asOf = date, through = asOf] = args;
			must(
				args.length <= 2 &&
					calendarDate(asOf) &&
					calendarDate(through) &&
					through <= asOf,
				"F5175 取込の照会日 [明細の期末日]。期末日には照会日以前の日付を指定してください。",
			);
			practiceState.reportDate = asOf;
			practiceState.balanceDay = through;
			savePractice();
			bankBalanceDesk($("company-output"), () => practiceLedger, asOf, through);
			return;
		}
		if (code === "F1564") {
			const [asOf = date, statement = ""] = args;
			must(
				args.length <= 2 &&
					calendarDate(asOf) &&
					(!statement || /^BS-\d{4}-\d{2}-\d{2}-\d+$/.test(statement)),
				"F1564 [照会日 YYYY-MM-DD] [取込伝票ID] と入力してください。",
			);
			practiceState.reportDate = asOf;
			practiceState.bankStatementDoc = statement;
			savePractice();
			showBankStatements(
				$("company-output"),
				practiceLedger,
				companyCode,
				asOf,
				statement,
			);
			companyMessage(companyCode + "　" + asOf + " までの取込済み明細表");
			return;
		}
		if (["BANK", "POOL", "F3265", "F3266A"].includes(code)) {
			const asOf = input || date;
			must(
				args.length <= 1 && calendarDate(asOf),
				code + " [YYYY-MM-DD] と入力してください。",
			);
			practiceState.reportDate = asOf;
			savePractice();
			if (code === "F3265" || code === "F3266A") {
				const output = $("company-output");
				output.dataset.asOf = asOf;
				await openCompanyPoolTool(code, asOf, output);
				return;
			}
			if (code === "POOL") {
				await showCompanyPool(asOf);
				return;
			}
			renderBankEvidence(
				$("company-output"),
				practiceLedger,
				companyCode,
				asOf,
			);
			companyMessage(
				companyCode +
					"　" +
					companies[companyCode].name +
					"　" +
					asOf +
					" 現在　銀行照合表",
			);
			return;
		}
		if (code === "ME23N") {
			const scope = purchaseSelection(args, date);
			practiceState.purchaseInquiry = scope;
			savePractice();
			purchaseDesk(
				$("company-output"),
				() => practiceLedger,
				companyCode,
				scope,
				(opts) => runCompany(["ME23N", ...opts].join(" ")),
			);
			return;
		}
		if (balanceCodes.includes(code)) {
			const scope = balanceSelection(args, date);
			practiceState.balanceInquiry = scope;
			savePractice();
			accountBalanceDesk(
				$("company-output"),
				() => practiceLedger,
				companyCode,
				scope,
				(opts) => runCompany([code, ...opts].join(" ")),
			);
			return;
		}
		if (glListCodes.includes(code)) {
			const scope = glSelection(args, date);
			glWorklist(
				$("company-output"),
				() => practiceLedger,
				companyCode,
				scope,
				(opts) => runCompany([code, ...opts].join(" ")),
			);
			practiceState.glScope = scope;
			savePractice();
			return;
		}
		if (code === "F.13") {
			must(args.length <= 1, "発注番号を一つ指定してください。");
			glClearDesk(
				$("company-output"),
				() => practiceLedger,
				companyCode,
				date,
				input,
				async (po, check, at) => {
					must(workDate() === at, "現在の業務日でテスト実行してください。");
					const posted = await postCompany((events, db) => {
						check(db);
						return [at, nextCompanyId(events), "gl-clear", po].join(" ");
					});
					must(posted, "消込の完了を確認できません。");
					return splitEvent(posted.line).id;
				},
			);
			return;
		}
		if (code === "MR11" || code === "MR11SHOW") {
			must(args.length <= 1, code + " の後に照会対象を一つ指定してください。");
			const isShow = code === "MR11SHOW",
				key = isShow ? "maintenance" : "po";
			const rows = reportRows(
				practiceLedger,
				date,
				isShow ? "grir-maintenance" : "grir-position",
			);
			if (input)
				must(
					rows.some((r) => r[key] === input),
					"この基準日で照会できる対象を指定してください。",
				);
			const remember = (selected) => {
				practiceState.grirSelection = {
					...practiceState.grirSelection,
					[code]: selected,
				};
				savePractice();
			};
			if (input) remember(input);
			grirDesk(
				$("company-output"),
				() => practiceLedger,
				{
					day: date,
					mode: code,
					selected: input || practiceState.grirSelection?.[code],
				},
				async (at, action, check) => {
					must(workDate() === at, "現在の業務日で試算してください。");
					const r = await postCompany((events, candidate) => {
						check(candidate);
						return [at, nextCompanyId(events), ...action].join(" ");
					});
					return r && splitEvent(r.line).id;
				},
				remember,
			);
			return;
		}
		if (code === "ZPOOL_INT") {
			must(args.length <= 1, "元の貸借伝票を一つ指定してください。");
			if (input)
				must(
					report(practiceLedger, date, "pool-loans").rows.some(
						(r) => r[0] === input,
					),
					"この基準日に照会できる貸借伝票を指定してください。",
				);
			const savedScope = practiceState.interestView || {};
			interestDesk(
				$("company-output"),
				() => practiceLedger,
				{ ...savedScope, loan: input || savedScope.loan, day: date },
				async (kind, values, actionDay, checked) => {
					must(workDate() === actionDay, "現在の業務日で照会してください。");
					must(
						values.every((v) => /^[A-Za-z0-9._-]{1,64}$/.test(v)),
						"各項目に空白を含まない識別子・日付・数値を入力してください。",
					);
					const r = await postCompany((events, candidate) => {
						checked?.(candidate);
						return [actionDay, nextCompanyId(events), kind, ...values].join(
							" ",
						);
					});
					return r && splitEvent(r.line).id;
				},
				(scope) => {
					practiceState.interestView = scope;
					savePractice();
				},
			);
			return;
		}
		if (code === "F2293") {
			const scope = { posting: args[0] || date, asOf: args[1] || date };
			const remember = (value) => {
				practiceState.periodInquiry = value;
				savePractice();
			};
			remember(scope);
			const form = postingPeriodDesk(
				$("company-output"),
				() => practiceLedger,
				scope,
				remember,
			);
			form.querySelector("input").focus();
			return;
		}
		if (["F2547A", "F2728", "F2729"].includes(code)) {
			must(args.length <= 1, "申請番号を一つ指定してください。");
			const root = $("company-output");
			verificationDesk(
				root,
				code,
				date,
				() => practiceLedger,
				async (kind, values, actionDay) => {
					must(workDate() === actionDay, "現在の業務日で照会してください。");
					const result = await postCompany((events) =>
						[actionDay, nextCompanyId(events), kind, ...values].join(" "),
					);
					if (!result) return null;
					return splitEvent(result.line).id;
				},
				{
					request: input || practiceState.reviewViews?.[code]?.request,
					actor: practiceState.reviewViews?.[code]?.actor,
					remember: (scope) => {
						practiceState.reviewViews ??= {};
						practiceState.reviewViews[code] = scope;
						savePractice();
					},
					fb01: practiceState.stage === "posted" ? null : practiceState.draft,
				},
			);
			return;
		}
		if (partnerScope) {
			const scope = partnerScope;
			practiceState.partnerArgs = [scope.party, scope.status, scope.asOf];
			savePractice();
			const form = partnerWorklist(
				$("company-output"),
				() => practiceLedger,
				code,
				scope,
				(options) => runCompany([code, ...options].join(" "), true),
			);
			form.querySelector(entered ? "button" : "input").focus();
			return;
		}
		if (instanceCodes.includes(code)) {
			const instance = qasInstances.find((s) => canon(s) === canon(input));
			must(
				!args.length || (code === "SM50" && args.length === 1 && instance),
				"SM51 または SM66、SM50 [インスタンス名] の形式で入力してください。",
			);
			processDesk($("company-output"), code, instance);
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
		if (qasViews.includes(code)) {
			normalQas(
				code,
				args.map((arg) => arg.toUpperCase()),
				entered,
			);
			return;
		}
		if (statementCodes.includes(code)) {
			const scope = statementSelection(args, date);
			practiceState.statementInquiry = scope;
			savePractice();
			statementDesk(
				$("company-output"),
				() => practiceLedger,
				companyCode,
				scope,
				(opts) => runCompany([code, ...opts].join(" ")),
			);
			return;
		}
		if (code === "REPORT") {
			const [d, name] = args.length === 2 ? args : [date, args[0]];
			must(
				name && calendarDate(d),
				"REPORT [YYYY-MM-DD] 帳票名 と入力してください。",
			);
			companyGrid(report(practiceLedger, d, name));
			return;
		}
		let verb = code === "FBRA" && args.length === 2 ? "gl-reset" : operation,
			fields = args,
			on = date,
			id;
		if (
			["F0770", "F6782"].includes(code) ||
			(code === "F110" && (!args.length || args[0].toUpperCase() === "HISTORY"))
		) {
			const scope = paymentSelection(
				code === "F110" ? args.slice(1) : args,
				date,
			);
			practiceState.paymentInquiry = scope;
			savePractice();
			paymentWorklist(
				$("company-output"),
				() => practiceLedger,
				code,
				scope,
				(fields) =>
					runCompany(
						[code, ...(code === "F110" ? ["HISTORY"] : []), ...fields].join(
							" ",
						),
					),
			);
			return;
		}
		if (code === "F110" || code === "F150") {
			const [act = "HISTORY", ...rest] = args;
			fields = rest;
			if (act.toUpperCase() === "HISTORY") {
				companyGrid(report(practiceLedger, date, "dunning-history"));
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
			verb =
				op.toUpperCase() === "FBRA" && rest.length === 2
					? "gl-reset"
					: postingCodes[op.toUpperCase()] || op.toLowerCase();
			fields = rest;
		}
		must(
			!(["pool-lend", "pool-repay"].includes(verb) && fields.length > 3) &&
				verb !== "transfer-debit",
			"支払依頼と銀行引落には F111 を開いてください。",
		);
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
		// A payment run or approval can create accounting documents of its own.
		const idSql = "'" + event.id.replaceAll("'", "''") + "'";
		const journal = sql(
			practiceLedger,
			`WITH posted_docs(doc) AS (
			SELECT ${idSql} UNION SELECT payment FROM payment_run_entries WHERE run = ${idSql}
			UNION SELECT journal FROM verification_decisions WHERE doc = ${idSql}
		) SELECT doc AS LAB_ID, ledger AS RLDNR, account AS RACCT, amount AS HSL, 'JPY' AS RHCUR
		  FROM ledger_lines WHERE doc IN (SELECT doc FROM posted_docs) ORDER BY doc,ordinal`,
		);
		if (journal.rows.length) companyGrid(journal);
		else $("company-output").replaceChildren(element("p", "元帳明細　0件"));
		if (verb === "verify-approve" && !journal.rows.length) {
			const [decision] = sql(
				practiceLedger,
				"SELECT status,reason FROM verification_decisions WHERE doc=" + idSql,
			).rows;
			if (decision?.[0] === "Failed")
				companyMessage(
					"転記失敗　" +
						event.id +
						"　" +
						decision[1] +
						"　F2729 で判定を照会できます。",
				);
			return;
		}
		if (!accepted.existing) {
			const kind =
				{
					clear: "cleared",
					reconcile: "matched",
					reset: "reset",
					unmatch: "cancelled",
					reverse: "cancelled",
					"negative-reverse": "cancelled",
					"reverse-adjust": "cancelled",
					"grir-cancel": "cancelled",
				}[verb] || (journal.rows.length ? "posted" : "recorded");
			receiptEffect(kind, $("company-receipt"));
		}
	} catch (e) {
		companyMessage(e.message || String(e));
	} finally {
		if (request === companyCommand)
			$("company-shell").setAttribute("aria-busy", "false");
	}
}
async function receiveCompanyChange(code) {
	if (code === transportKey) {
		if (practiceMode === "free")
			await $("company-output")?.refreshTransports?.();
		return;
	}
	if (code === schedulerKey) {
		if (practiceMode === "free")
			await $("company-output")?.refreshScheduledJobs?.();
		return;
	}
	if (code === transferRegisterKey || code === transferReleaseKey) {
		if (practiceMode === "free") {
			await $("company-output")?.refreshCashForecast?.();
			if (practiceState.transaction === "F3265")
				$("company-output")?.invalidateProposal?.();
		}
		if (
			practiceMode === "free" &&
			["F0691", "F111"].includes(practiceState.transaction)
		)
			await $("company-output")?.refreshTransferRequests?.();
		return;
	}
	if (code === cashProfileKey && practiceMode === "free") {
		await $("company-output")?.refreshCashProfiles?.();
		return;
	}
	if (code === poolRegisterKey && practiceMode === "free") {
		$("company-output")?.notifyContractChange?.();
		return;
	}
	if (!companyStore || !Object.hasOwn(companies, code)) return;
	await accessCompanyBooks([code]);
	if (practiceMode !== "free" || companyPosting) return;
	const output = $("company-output");
	await output?.refreshCashForecast?.();
	if (code === companyCode) {
		syncCompany();
		output?.refreshPartnerItems?.();
		output?.refreshPaymentEvidence?.();
		output?.refreshBalances?.();
		output?.refreshCashPosition?.();
		output?.refreshPurchase?.();
		output?.refreshStatement?.();
		output?.refreshGl?.();
		output?.refreshPeriods?.();
		output?.refreshInterest?.();
		output?.refreshGrir?.();
		output?.refreshVerification?.();
		showPracticeReport("docs");
		$("company-store").textContent = "会社帳簿 · 別タブからの更新を反映済み";
	}
	if (["F0691", "F111"].includes(practiceState.transaction))
		await output?.refreshTransferRequests?.();
	if (practiceState.transaction === "F0691")
		await output?.refreshTransferEvidence?.();
	if (!output?.dataset.asOf) return;
	if (code === companyCode && practiceState.transaction === "F1520")
		output.refreshBankItems?.();
	if (code === companyCode && practiceState.transaction === "F6388") {
		output.refreshMonitor?.(practiceLedger);
	}
	if (code === companyCode && practiceState.transaction === "F1564")
		showBankStatements(
			output,
			practiceLedger,
			companyCode,
			output.dataset.asOf,
			practiceState.bankStatementDoc,
		);
	if (practiceState.transaction === "F3265") output.invalidateProposal?.();
	if (practiceState.transaction === "POOL")
		await showCompanyPool(output.dataset.asOf);
	if (
		code === companyCode &&
		practiceState.transaction === "BANK" &&
		output === $("company-output")
	)
		renderBankEvidence(
			output,
			practiceLedger,
			companyCode,
			output.dataset.asOf,
		);
}
function initCompany() {
	const selector = $("company-select");
	for (const [code, detail] of Object.entries(companies))
		selector.append(new Option(code + "　" + detail.name, code));
	selector.onchange = () => switchCompany(selector.value);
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
	initCommandPicker();
	$("company-day").onchange = () => {
		if (calendarDate($("company-day").value)) {
			practiceState.workDay = $("company-day").value;
			$("company-output")?.refreshVerification?.(practiceState.workDay);
			$("company-output")?.refreshInterest?.(practiceState.workDay);
			$("company-output")?.refreshGrir?.(practiceState.workDay);
			$("company-output")?.setGlDay?.(practiceState.workDay);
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
	const refresh = (code) =>
		receiveCompanyChange(code).catch((e) =>
			companyMessage(e.message || String(e)),
		);
	window.addEventListener("storage", (event) => {
		if (
			[
				transportKey,
				schedulerKey,
				poolRegisterKey,
				cashProfileKey,
				transferRegisterKey,
				transferReleaseKey,
			].includes(event.key)
		)
			refresh(event.key);
		const code = Object.keys(companies).find(
			(id) => companyKey(id) === event.key,
		);
		if (code) refresh(code);
	});
	if (companyStore && typeof BroadcastChannel !== "undefined") {
		companyChannel = new BroadcastChannel("erp-lab-company-books");
		companyChannel.onmessage = (event) => refresh(event.data);
	}
}
