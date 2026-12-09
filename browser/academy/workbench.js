// The course and the two practice ledgers use the same six FI header fields.
const headerFields = [
	["company", "Company Code", "会社コード", [["L001", "工場会社"]]],
	["type", "Document Type", "伝票タイプ", [["SA", "G/L account document"]]],
	["docDate", "Document Date", "証憑の日付"],
	["postingDate", "Posting Date", "元帳に記帳する日"],
	["currency", "Currency", "伝票通貨", [["JPY", "日本円"]]],
	["reference", "Reference", "元の証憑の参照番号"],
];
const itemFields = [
	[
		"key",
		"Posting Key",
		"転記キー",
		[
			["40", "G/L 借方"],
			["50", "G/L 貸方"],
		],
	],
	["account", "G/L Account", "勘定", Object.entries(draftAccounts)],
	["amount", "Amount", "金額（円）"],
];
function voucherForm(root, fields, defaults, actionLabel, accept) {
	const form = element("form", "");
	form.className = "voucher-form";
	for (const [name, en, ja, options] of fields) {
		const field = element("div", ""),
			label = element("label", en),
			row = element("div", ""),
			input = element("input", "");
		field.className = "voucher-field";
		row.className = "field-input";
		input.id = root.id + "-" + name;
		input.name = name;
		input.required = true;
		input.spellcheck = false;
		input.autocomplete = "off";
		input.value = defaults[name] || "";
		if (name.endsWith("Date")) {
			input.placeholder = "YYYY-MM-DD";
			input.pattern = "[0-9]{4}-[0-9]{2}-[0-9]{2}";
		}
		if (name === "amount") input.inputMode = "numeric";
		label.htmlFor = input.id;
		const key = fieldTerms[name];
		if (key) input.dataset.term = key;
		else label.append(element("span", ja));
		row.append(input);
		if (options) {
			const picker = element("select", "");
			picker.setAttribute("aria-label", en + " の候補");
			picker.title = ja + "の候補";
			if (key) picker.dataset.term = key;
			picker.append(new Option("", ""));
			for (const [code, description] of options)
				picker.append(new Option(code + "　" + description, code));
			picker.onchange = () => {
				if (picker.value) {
					input.value = picker.value;
					input.dispatchEvent(new Event("input", { bubbles: true }));
				}
				picker.value = "";
				input.focus();
			};
			input.addEventListener("keydown", (e) => {
				if (e.key === "F4") {
					e.preventDefault();
					picker.focus();
					try {
						picker.showPicker?.();
					} catch {}
				}
			});
			row.append(picker);
		}
		field.append(label);
		if (key) field.append(termLink(ja, key, input));
		field.append(row);
		form.append(field);
	}
	const button = element("button", actionLabel + "　↵");
	button.type = "submit";
	form.append(button);
	form.onsubmit = (e) => {
		e.preventDefault();
		const values = Object.fromEntries(
			[...new FormData(form)].map(([k, v]) => [k, canon(v)]),
		);
		accept(values, form);
	};
	root.append(form);
	return form;
}
function headerValue(h) {
	return headerFields.map(([name]) => h[name]).join(" ");
}
function itemValue(i) {
	return [i.key, i.account, i.amount].join(" ");
}
function courseVoucherEditor(stage) {
	const root = $("voucher-editor");
	root.hidden = false;
	if (stage === 1)
		voucherForm(
			root,
			headerFields,
			{ company: "L001", type: "SA", currency: "JPY" },
			"ヘッダを登録",
			(h) => submit(headerValue(h)),
		);
	else
		voucherForm(root, itemFields, {}, "明細を追加", async (i, form) => {
			if (await submit(itemValue(i))) {
				form.reset();
				form.elements.namedItem("key").focus();
			}
		});
	root.append(
		element(
			"small",
			"Tab で移動。候補のある項目は F4 または ▾ で選べます。一行入力は下のコマンド欄へ。",
		),
	);
}
let practiceMode, practiceState, practiceLedger;
const practiceMemory = {};
function practiceSlot(mode) {
	return mode === "free" && companyCode !== "L001"
		? mode + "-" + companyCode
		: mode;
}
const practiceStart = "2026-07-01 CAPITAL capital 100000";
function newPractice() {
	return { events: [], draft: null, stage: "header" };
}
function savePractice() {
	practiceMemory[practiceSlot(practiceMode)] = practiceState;
	if (!localRecordsAllowed) return;
	try {
		sessionStorage.setItem(
			"erp-lab-practice-" + practiceSlot(practiceMode),
			JSON.stringify(
				practiceMode === "free"
					? { ...practiceState, events: [] }
					: practiceState,
			),
		);
	} catch {
		$("wb-storage").textContent =
			"このタブのメモリに記録中。元帳は SQLite で保存できます。";
	}
}
function practiceNotice(message) {
	$("wb-status").textContent = message;
}
function practiceAction(fn) {
	return async (...args) => {
		try {
			await fn(...args);
		} catch (e) {
			practiceNotice(e.message || String(e));
		}
	};
}
function openWorkbench(mode, initialCode) {
	if (busy || companyPosting) return;
	if (active) home(false);
	guidedShift = false;
	practiceMode = mode;

	const url = new URL(location.href);
	url.searchParams.delete("station");
	url.searchParams.delete("tcode");
	if (companyCode === "L001") url.searchParams.delete("company");
	else url.searchParams.set("company", companyCode);
	if (mode === "free") url.searchParams.delete("mode");
	else url.searchParams.set("mode", mode);
	history.replaceState(null, "", url);
	let stored = practiceMemory[practiceSlot(mode)];
	try {
		if (localRecordsAllowed)
			stored ??= JSON.parse(
				sessionStorage.getItem("erp-lab-practice-" + practiceSlot(mode)),
			);
	} catch {}
	practiceState = stored || newPractice();
	if (mode === "free") practiceState.events = companyEvents();
	practiceLedger?.free();
	practiceLedger =
		mode === "free"
			? companyLedger(companyCode, practiceState.events)
			: openLedger([practiceStart, ...practiceState.events]);
	$("company-select").value = companyCode;
	document.body.classList.add("on-duty", "in-practice");
	$("dispatch").hidden = true;
	$("station").hidden = true;
	$("workbench").hidden = false;
	markNavigation(mode === "free" ? "system" : "guide");
	$("company-shell").hidden = mode !== "free";
	$("wb-home").textContent =
		mode === "free" ? "取引メニュー　Esc" : "← 業務端末　Esc";
	$("wb-slip").hidden = mode !== "guide";
	$("wb-brief").hidden = mode === "guide";
	$("wb-mode").textContent = mode === "guide" ? "初心者ガイド" : "通常業務";
	$("wb-title").textContent =
		mode === "guide" ? "銀行手数料を記帳する" : "一般仕訳　FB01";
	$("wb-brief").textContent =
		mode === "guide"
			? "銀行通知 BK-731　2026-07-31。預金口座から手数料600円が引き落とされた。"
			: "会社 " +
				companyCode +
				" の一般仕訳を登録します。Reference には元の証憑の番号を入力してください。";
	$("wb-storage").textContent =
		mode === "free"
			? temporaryEvents === null
				? "転記済みの伝票はこのブラウザの会社帳簿に保存されます。"
				: "この配信先ではメモリに記帳します。閉じる前に SQLite を保存してください。"
			: localRecordsAllowed
				? "このタブ専用の練習帳簿。登録済みの内容は再読み込み後も続けられます。"
				: "この配信先では閉じると練習帳簿が消えます。";
	$("wb-receipt").hidden = true;
	$("wb-result").replaceChildren();
	practiceNotice("");
	$("wb-asof").value = practiceState.events.reduce(
		(last, line) => (line.slice(0, 10) > last ? line.slice(0, 10) : last),
		practiceStart.slice(0, 10),
	);
	$("guide-directory").hidden = mode !== "guide";
	if (mode === "guide") {
		drawGuidedDirectory();
		$("workbench").querySelector(".workspace-grid").hidden = false;
		$("workbench").querySelector(".bar").hidden = false;
		renderPractice();
		$("guide-welcome").focus();
	} else {
		showCompanyLegacy();
		$("company-day").value = practiceState.workDay || day;
		const code = initialCode || practiceState.transaction || "MENU";
		if (initialCode) {
			if (code === "FB01") activateTransaction(code);
			else runCompany(code);
		} else if (
			[
				"BANK",
				"POOL",
				"F3265",
				"F3266A",
				"F1564",
				"F1520",
				"F6388",
				"F5175",
				"F5380",
			].includes(code)
		)
			runCompany(
				[
					code,
					practiceState.reportDate || $("company-day").value,
					code === "F5380"
						? practiceState.cashPositionProfile
						: code === "F1520"
							? practiceState.bankItem
							: code === "F1564"
								? practiceState.bankStatementDoc
								: code === "F5175"
									? practiceState.balanceDay
									: code === "F6388"
										? practiceState.monitorDay
										: "",
				]
					.filter(Boolean)
					.join(" "),
			);
		else if (["ZPOOL_INT", "MR11", "MR11SHOW", "F5399"].includes(code))
			runCompany(code);
		else if (glListCodes.includes(code))
			runCompany(
				[
					code,
					...(practiceState.glScope ? glArgs(practiceState.glScope) : []),
				].join(" "),
			);
		else if (code === "F.13") runCompany(code);
		else if (statementCodes.includes(code)) {
			const scope = practiceState.statementInquiry;
			runCompany([code, ...(scope ? statementArgs(scope) : [])].join(" "));
		} else if (code === "ME23N") {
			const scope = practiceState.purchaseInquiry;
			runCompany(scope ? [code, scope.po, scope.asOf].join(" ") : code);
		} else if (balanceCodes.includes(code)) {
			const scope = practiceState.balanceInquiry;
			runCompany(
				scope
					? [code, scope.account, scope.asOf, scope.ledger].join(" ")
					: code,
			);
		} else if (["F110", "F0770", "F6782"].includes(code)) {
			const scope = practiceState.paymentInquiry;
			runCompany(
				[
					code,
					...(code === "F110" ? ["HISTORY"] : []),
					...(scope ? [scope.proposal, scope.asOf] : []),
				].join(" "),
			);
		} else if (cashFlowCodes.includes(code)) {
			runCompany(
				practiceState.cashScope
					? code + " " + cashArgs(practiceState.cashScope)
					: code,
			);
		} else if (transportCodes.includes(code))
			runCompany(
				[code, practiceState.transportSelection].filter(Boolean).join(" "),
			);
		else if (code === "F2293") {
			const scope = practiceState.periodInquiry;
			runCompany(scope ? [code, scope.posting, scope.asOf].join(" ") : code);
		} else if (["F2547A", "F2728", "F2729"].includes(code)) runCompany(code);
		else if (Object.hasOwn(partnerAccounts, code))
			runCompany([code, ...(practiceState.partnerArgs || [])].join(" "));
		else if (code === "SP01")
			runCompany([code, practiceState.spoolId].filter(Boolean).join(" "));
		else if (code === "SM37")
			runCompany([code, practiceState.jobFilter].filter(Boolean).join(" "));
		else if (["SM36", "F1240"].includes(code)) runCompany(code);
		else if (code === "F111")
			runCompany(
				[code, practiceState.transferPaymentId].filter(Boolean).join(" "),
			);
		else if (code === "F0691")
			runCompany(
				code + (practiceState.transferId ? " " + practiceState.transferId : ""),
			);
		else if (qasViews.includes(code) || instanceCodes.includes(code))
			runCompany(code);
		else activateTransaction(code);
	}
	showPracticeReport(
		practiceMode === "guide" && practiceState.stage === "posted"
			? "trial"
			: "docs",
	);
}
function leavePractice() {
	if (!practiceMode) return;
	savePractice();
	practiceLedger.free();
	practiceLedger = null;
	practiceMode = null;
	document.body.classList.remove("in-practice");
	$("workbench").hidden = true;
}
function closeWorkbench() {
	if (companyPosting) return;
	if (practiceMode === "free") activateTransaction("MENU");
	else openWorkbench("free");
}

function showPracticeReport(view) {
	const box = $("wb-result"),
		asOf = $("wb-asof").value;
	box.replaceChildren();
	$("wb-query-status").textContent = "";
	if (!calendarDate(asOf)) {
		$("wb-query-status").textContent =
			"基準日には暦にある日付を YYYY-MM-DD で入力してください。";
		$("wb-asof").focus();
		return;
	}
	box.append(
		element(
			"p",
			asOf + " 現在　" + (view === "docs" ? "伝票一覧" : "試算表（円）"),
		),
	);
	if (view === "docs") {
		const docs = sql(
			practiceLedger,
			"SELECT BELNR, substr(BUDAT,1,4)||'-'||substr(BUDAT,5,2)||'-'||substr(BUDAT,7), XBLNR, LAB_ID FROM BKPF WHERE BUDAT <= '" +
				asOf.replaceAll("-", "") +
				"' ORDER BY BELNR DESC",
		);
		drawGrid(
			{
				columns: ["伝票番号", "転記日", "参照"],
				rows: docs.rows.map((r) => r.slice(0, 3)),
			},
			box,
		);
		const detail = element("div", "");
		const rows = box.querySelectorAll("tbody tr");
		for (const [i, [number, , , id]] of docs.rows.entries()) {
			const cell = rows[i].cells[0];
			cell.replaceChildren();
			addButton(cell, number, () => {
				detail.replaceChildren(element("h4", "伝票 " + number + " の明細"));
				drawGrid(captureDoc(id, practiceLedger), detail);
			});
		}
		box.append(detail);
	} else {
		const trial = report(practiceLedger, asOf, "trial");
		const rows = trial.rows.filter(
			(r) => r[0] === "TOTAL" || r.slice(2).some((n) => n !== "0"),
		);
		drawGrid(
			{
				columns: [
					"勘定",
					"名称",
					"借方取引高",
					"貸方取引高",
					"借方残高",
					"貸方残高",
				],
				rows,
			},
			box,
		);
		const detail = element("div", "");
		for (const tr of box.querySelectorAll("tbody tr")) {
			const cell = tr.cells[0],
				code = cell.textContent;
			if (code === "TOTAL") continue;
			cell.replaceChildren();
			addButton(cell, code, () => {
				const lines = JSON.parse(
					practiceLedger.query(
						"/api/account",
						new URLSearchParams({ code, day: asOf }).toString(),
					),
				);
				detail.replaceChildren(
					element("h4", code + "　" + asOf + " までの仕訳明細"),
				);
				drawGrid(
					{
						columns: ["転記日", "教材伝票", "明細", "借方 JPY", "貸方 JPY"],
						rows: lines.rows.map(([date, id, , ordinal, , , signed]) => [
							date,
							id,
							ordinal,
							signed.startsWith("-") ? "" : signed,
							signed.startsWith("-") ? signed.slice(1) : "",
						]),
					},
					detail,
				);
			});
		}
		box.append(detail);
	}
}
function initWorkbench() {
	for (const mode of ["guide", "free"]) {
		$("start-" + mode).onclick = () => {
			openWorkbench(mode);
		};
	}
	$("wb-home").onclick = closeWorkbench;
	$("wb-query").onsubmit = (e) => {
		e.preventDefault();
		showPracticeReport(e.submitter?.id === "wb-docs" ? "docs" : "trial");
	};
	$("wb-asof").oninput = () => {
		$("wb-result").replaceChildren();
		$("wb-query-status").textContent =
			"基準日を変更しました。照会する帳票を選んでください。";
	};
	$("wb-export").onclick = () =>
		download(
			practiceLedger,
			"erp-" + (practiceMode === "free" ? companyCode : practiceMode),
		);
	document.addEventListener("keydown", (e) => {
		if (
			!$("term-dialog").open &&
			practiceMode &&
			!e.defaultPrevented &&
			e.key === "Escape" &&
			!e.isComposing &&
			!(e.target instanceof HTMLSelectElement)
		) {
			e.preventDefault();
			closeWorkbench();
		}
	});
}
function calendarDate(d) {
	const t = new Date(d + "T00:00:00Z");
	return (
		/^\d{4}-\d\d-\d\d$/.test(d) &&
		!d.startsWith("0000-") &&
		Number.isFinite(+t) &&
		t.toISOString().slice(0, 10) === d
	);
}
function practiceHeader(h) {
	const code = practiceMode === "free" ? companyCode : "L001";
	must(h.company === code, "この帳簿の Company Code は " + code + " です。");
	must(h.type === "SA", "この帳簿では G/L 伝票 SA を使用します。");
	must(h.currency === "JPY", "Currency は JPY です。");
	for (const d of [h.docDate, h.postingDate])
		must(calendarDate(d), "暦にある日付を YYYY-MM-DD で入力してください。");
	must(
		h.docDate <= h.postingDate,
		"この練習帳簿では証憑日以降を転記日に指定します。",
	);
	must(
		h.postingDate >= practiceStart.slice(0, 10),
		"転記日は開始残高の 2026-07-01 以降です。",
	);
	must(
		/^[A-Z0-9_-]{1,16}$/.test(h.reference),
		"Reference は半角英数字・ハイフン・下線で1〜16文字です。",
	);
	if (practiceMode === "guide")
		must(
			h.reference === "BK-731" && h.docDate === day && h.postingDate === day,
			"BK-731 の銀行通知から証憑日と転記日を写してください。",
		);
	delete practiceState.editingHeader;
	const lines = practiceState.draft?.lines || [];
	practiceState.draft = { ...h, lines };
	practiceState.stage = "items";
	savePractice();
	renderPractice();
	practiceNotice("ヘッダを登録しました。勘定と金額を明細に入力します。");
}
function renderPractice() {
	const root = $("wb-form"),
		buttons = $("wb-actions"),
		draft = practiceState.draft,
		stage = practiceState.stage,
		guided = practiceMode === "guide";
	root.replaceChildren();
	buttons.replaceChildren();
	$("wb-draft").replaceChildren();
	$("wb-receipt").hidden = true;
	const instructions = $("wb-guide");
	instructions.replaceChildren();
	if (guided) {
		const hints = [
			[
				"通知から伝票の基本情報を写す",
				"銀行通知は、何が起きたかを確かめる資料です。これを証憑と呼びます。ヘッダは伝票全体に共通する欄です。会社 L001 はこの工場、タイプ SA は一般仕訳、通貨 JPY は円を表します。Document Date と Posting Date に 2026-07-31、Reference に BK-731 を入力します。",
			],
			[
				"借方と貸方を記入する",
				"仕訳には借方（左）と貸方（右）があります。この工場では 5100 が手数料の費用、1000 が預金です。費用が増えたので 40・5100・600。預金が減ったので 50・1000・600。各行を追加し、差額が0円になったら試算します。",
			],
			[
				"試算した明細を転記する",
				"費用の借方600円と預金の貸方600円を確認し、「元帳に転記」を押します。",
			],
			[
				"元帳で確かめる",
				"2026-07-30 と 2026-07-31 の試算表を引き、預金の借方残高を比べます。31日の費用は 5100 の行で確認します。勘定番号を開くと内訳が出ます。",
			],
		];
		const ix = ["header", "items", "simulated", "posted"].indexOf(stage);
		instructions.append(
			element("h3", "手順 " + (ix + 1) + " / 4　" + hints[ix][0]),
			element("p", hints[ix][1]),
		);
	}
	linkTerms(instructions.querySelector("p"));
	const action = (title, fn) => addButton(buttons, title, practiceAction(fn));
	if (stage === "posted") {
		if (guided && !practiceState.reconciled) {
			guideReconciliation(root);
			return;
		}
		if (guided)
			root.append(
				element(
					"p",
					"照合済　銀行通知 BK-731 の引落額と預金・費用の動きが一致しました。",
				),
			);
		if (guided)
			action("次の業務へ　工場の製造と決算", () =>
				startGuidedWork(trackMap.get("month-one")),
			);
		const btn = action(guided ? "業務端末へ進む" : "次の伝票を入力", () => {
			if (guided) {
				openWorkbench("free");
				return;
			}
			practiceState.draft = null;
			practiceState.stage = "header";
			savePractice();
			renderPractice();
			practiceNotice("");
		});
		if (guided)
			action("見本の帳簿で初めから練習", () => {
				practiceState = newPractice();
				savePractice();
				openWorkbench("guide");
			});
		btn.focus();
		return;
	}
	if (stage === "header") {
		const form = voucherForm(
			root,
			guided
				? headerFields
				: [
						[
							"company",
							"Company Code",
							"会社コード",
							[[companyCode, companies[companyCode].name]],
						],
						...headerFields.slice(1),
					],
			practiceState.editingHeader ||
				draft || {
					company: guided ? "L001" : companyCode,
					type: "SA",
					currency: "JPY",
					docDate: guided ? "" : workDate(),
					postingDate: guided ? "" : workDate(),
				},
			"ヘッダを登録",
			practiceAction(practiceHeader),
		);
		if (!guided)
			form.oninput = () => {
				practiceState.editingHeader = Object.fromEntries(new FormData(form));
				savePractice();
			};
		form.elements.namedItem("docDate").focus();
		return;
	}
	root.append(
		element(
			"p",
			draft.company +
				"　" +
				draft.type +
				"　" +
				draft.currency +
				"　／　証憑日 " +
				draft.docDate +
				"　転記日 " +
				draft.postingDate +
				"　／　" +
				draft.reference,
		),
	);
	const feedback = draftReview(draft);
	$("wb-draft").append(element("p", feedback.message));
	drawGrid(feedback.grid, $("wb-draft"));
	if (stage === "items") {
		const form = voucherForm(
			root,
			itemFields,
			practiceState.editingItem || {},
			"明細を追加",
			practiceAction((i) => {
				editDraft(draft, itemValue(i));
				delete practiceState.editingItem;
				savePractice();
				renderPractice();
				practiceNotice("明細を追加しました。");
			}),
		);
		if (!guided)
			form.oninput = () => {
				practiceState.editingItem = Object.fromEntries(new FormData(form));
				savePractice();
			};
		form.elements.namedItem("key").focus();
		action("ヘッダを修正", () => {
			practiceState.stage = "header";
			savePractice();
			renderPractice();
		});
		if (draft.lines.length)
			action("末尾の明細を取り消す", () => {
				draft.lines.pop();
				savePractice();
				renderPractice();
				practiceNotice("末尾の明細を取り消しました。");
			});
		action("試算する", () => {
			must(
				draft.lines.length >= 2 && feedback.gap === 0,
				"2行以上を入力し、借方・貸方を一致させてください。" + feedback.message,
			);
			const copy = new Ledger(practiceLedger.snapshot(), "");
			try {
				copy.replay(practiceEvent());
			} finally {
				copy.free();
			}
			if (guided)
				must(
					draft.lines.length === 2 &&
						draft.lines.some(
							([k, a, v]) => k === "40" && a === "5100" && v === 600,
						) &&
						draft.lines.some(
							([k, a, v]) => k === "50" && a === "1000" && v === 600,
						),
					"銀行通知は手数料600円です。費用の借方と預金の貸方を照合してください。",
				);
			delete practiceState.editingItem;
			practiceState.stage = "simulated";
			savePractice();
			renderPractice();
			receiptEffect("simulated", $("wb-receipt"));
			practiceNotice("試算済み。明細を確認してから転記してください。");
		});
		return;
	}
	action("元帳に転記", async () => {
		if (guided) {
			const line = practiceEvent();
			practiceLedger.replay(line);
			practiceState.events.push(line);
		} else if (
			!(await postCompany((events) => draftEvent(draft, nextCompanyId(events))))
		)
			return;
		practiceState.stage = "posted";
		savePractice();
		$("wb-asof").value = draft.postingDate;
		renderPractice();
		showPracticeReport(guided ? "trial" : "docs");
		receiptEffect("posted", $("wb-receipt"));
		practiceNotice(draft.reference + " を転記しました。");
	}).focus();
	action("明細に戻る", () => {
		practiceState.stage = "items";
		savePractice();
		renderPractice();
	});
}
function guideReconciliation(root) {
	const checks = [
		[
			"before",
			"Bank · 2026-07-30",
			"1000 預金の借方残高",
			"2026-07-30",
			"1000",
		],
		["after", "Bank · 2026-07-31", "1000 預金の借方残高", "2026-07-31", "1000"],
		[
			"fee",
			"Expenses · 2026-07-31",
			"5100 費用の借方残高",
			"2026-07-31",
			"5100",
		],
	];
	const form = voucherForm(
		root,
		checks.map(([name, en, ja]) => [name, en, ja]),
		{},
		"残高を照合",
		(entries, form) => {
			for (const [name, , label, date, code] of checks) {
				const trial = report(practiceLedger, date, "trial");
				const row = trial.rows.find((r) => r[0] === code);
				const typed = entries[name];
				if (
					!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(typed) ||
					BigInt(typed.replaceAll(",", "")) !==
						BigInt(row[trial.columns.indexOf("debit_balance")])
				) {
					$("wb-asof").value = date;
					showPracticeReport("trial");
					practiceNotice(
						date +
							" の試算表を表示しました。" +
							label +
							"を読み直してください。借方取引高から貸方取引高を引くと、この勘定の残高になります。",
					);
					form.elements.namedItem(name).select();
					form.elements.namedItem(name).focus();
					return;
				}
			}
			practiceState.reconciled = true;
			savePractice();
			renderPractice();
			receiptEffect("matched", $("wb-receipt"));
			practiceNotice(
				"照合できました。手数料の分だけ預金が減り、同額の費用が増えています。",
			);
		},
	);
	for (const input of form.querySelectorAll("input"))
		input.inputMode = "numeric";
	form.elements.namedItem("before").focus();
}
function practiceEvent() {
	return draftEvent(practiceState.draft, nextCompanyId(practiceState.events));
}
