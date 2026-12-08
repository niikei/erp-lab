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
		label.append(element("span", ja));
		row.append(input);
		if (options) {
			const picker = element("select", "");
			picker.setAttribute("aria-label", en + " の候補");
			picker.title = ja + "の候補";
			picker.append(new Option("", ""));
			for (const [code, description] of options)
				picker.append(new Option(code + "　" + description, code));
			picker.onchange = () => {
				if (picker.value) input.value = picker.value;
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
		field.append(label, row);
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
const practiceStart = "2026-07-01 CAPITAL capital 100000";
function newPractice() {
	return { events: [], draft: null, stage: "header" };
}
function savePractice() {
	practiceMemory[practiceMode] = practiceState;
	try {
		sessionStorage.setItem(
			"erp-lab-practice-" + practiceMode,
			JSON.stringify(practiceState),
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
	return (...args) => {
		try {
			fn(...args);
		} catch (e) {
			practiceNotice(e.message || String(e));
		}
	};
}
function openWorkbench(mode) {
	if (busy) return;
	practiceMode = mode;
	practiceLastButton = "start-" + mode;
	const url = new URL(location.href);
	url.searchParams.delete("station");
	url.searchParams.set("mode", mode);
	history.replaceState(null, "", url);
	let stored = practiceMemory[mode];
	try {
		stored ??= JSON.parse(sessionStorage.getItem("erp-lab-practice-" + mode));
	} catch {}
	practiceState = stored || newPractice();
	practiceLedger?.free();
	practiceLedger = openLedger([practiceStart, ...practiceState.events]);
	document.body.classList.add("on-duty", "in-practice");
	$("dispatch").hidden = true;
	$("station").hidden = true;
	$("workbench").hidden = false;
	$("wb-slip").hidden = mode !== "guide";
	$("wb-brief").hidden = mode === "guide";
	$("wb-mode").textContent = mode === "guide" ? "初心者ガイド" : "自由演習";
	$("wb-title").textContent =
		mode === "guide" ? "銀行手数料を記帳する" : "工場の自由帳簿";
	$("wb-brief").textContent =
		mode === "guide"
			? "銀行通知 BK-731　2026-07-31。預金口座から手数料600円が引き落とされた。"
			: "会社 L001、通貨 JPY。開始時の預金と資本金は各100,000円。収入や費用の伝票を作り、借方・貸方と残高を確かめてください。";
	$("wb-storage").textContent =
		"このタブ専用の練習帳簿。登録済みの内容は再読み込み後も続けられます。";
	$("wb-receipt").hidden = true;
	$("wb-result").replaceChildren();
	practiceNotice("");
	renderPractice();
	showPracticeReport("docs");
}
function closeWorkbench() {
	savePractice();
	practiceLedger.free();
	practiceLedger = null;
	practiceMode = null;
	document.body.classList.remove("in-practice");
	const url = new URL(location.href);
	url.searchParams.delete("mode");
	history.replaceState(null, "", url);
	$("workbench").hidden = true;
	home(false);
	$(practiceLastButton).focus();
}
let practiceLastButton = "start-guide";
function showPracticeReport(view) {
	const box = $("wb-result");
	box.replaceChildren();
	if (view === "docs") {
		const docs = sql(
			practiceLedger,
			"SELECT BELNR, substr(BUDAT,1,4)||'-'||substr(BUDAT,5,2)||'-'||substr(BUDAT,7), XBLNR, LAB_ID FROM BKPF ORDER BY BELNR DESC",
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
		const asOf = practiceState.events.reduce(
			(date, line) => (line.slice(0, 10) > date ? line.slice(0, 10) : date),
			practiceStart.slice(0, 10),
		);
		box.append(element("p", "基準日 " + asOf));
		drawGrid(report(practiceLedger, asOf, "trial"), box);
	}
}
function initWorkbench() {
	for (const mode of ["guide", "free"]) {
		$("start-" + mode).onclick = () => {
			practiceLastButton = "start-" + mode;
			openWorkbench(mode);
		};
	}
	$("wb-home").onclick = closeWorkbench;
	$("wb-trial").onclick = () => showPracticeReport("trial");
	$("wb-docs").onclick = () => showPracticeReport("docs");
	$("wb-export").onclick = () =>
		download(practiceLedger, "erp-" + practiceMode);
	document.addEventListener("keydown", (e) => {
		if (
			practiceMode &&
			e.key === "Escape" &&
			!e.isComposing &&
			!(e.target instanceof HTMLSelectElement)
		) {
			e.preventDefault();
			closeWorkbench();
		}
	});
}
function practiceHeader(h) {
	must(h.company === "L001", "Company Code は L001 です。");
	must(h.type === "SA", "この帳簿では G/L 伝票 SA を使用します。");
	must(h.currency === "JPY", "Currency は JPY です。");
	for (const d of [h.docDate, h.postingDate]) {
		const t = new Date(d + "T00:00:00Z");
		must(
			/^\d{4}-\d\d-\d\d$/.test(d) &&
				Number.isFinite(+t) &&
				t.toISOString().slice(0, 10) === d,
			"暦にある日付を YYYY-MM-DD で入力してください。",
		);
	}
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
				"証憑をヘッダに写す",
				"会社 L001・タイプ SA・通貨 JPY。Document Date と Posting Date に 2026-07-31、Reference に BK-731 を入力します。",
			],
			[
				"借方と貸方を記入する",
				"費用が増えたので 40・5100・600。預金が減ったので 50・1000・600。各行を追加し、差額が0円になったら試算します。",
			],
			[
				"試算した明細を転記する",
				"費用の借方600円と預金の貸方600円を確認し、「元帳に転記」を押します。",
			],
			[
				"元帳で確かめる",
				"試算表を開き、預金が100,000円から99,400円に減り、費用が600円増えたことを確認します。",
			],
		];
		const ix = ["header", "items", "simulated", "posted"].indexOf(stage);
		instructions.append(
			element("h3", "手順 " + (ix + 1) + " / 4　" + hints[ix][0]),
			element("p", hints[ix][1]),
		);
	}
	const action = (title, fn) => addButton(buttons, title, practiceAction(fn));
	if (stage === "posted") {
		const btn = action(
			guided ? "自由演習で別の仕訳を作る" : "次の伝票を入力",
			() => {
				if (guided) {
					practiceLastButton = "start-free";
					openWorkbench("free");
					return;
				}
				practiceState.draft = null;
				practiceState.stage = "header";
				savePractice();
				renderPractice();
				practiceNotice("");
			},
		);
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
			headerFields,
			draft || { company: "L001", type: "SA", currency: "JPY" },
			"ヘッダを登録",
			practiceAction(practiceHeader),
		);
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
			{},
			"明細を追加",
			practiceAction((i) => {
				editDraft(draft, itemValue(i));
				savePractice();
				renderPractice();
				practiceNotice("明細を追加しました。");
			}),
		);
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
			practiceState.stage = "simulated";
			savePractice();
			renderPractice();
			receiptEffect("simulated", $("wb-receipt"));
			practiceNotice("試算済み。明細を確認してから転記してください。");
		});
		return;
	}
	action("元帳に転記", () => {
		const line = practiceEvent();
		practiceLedger.replay(line);
		practiceState.events.push(line);
		practiceState.stage = "posted";
		savePractice();
		renderPractice();
		showPracticeReport("docs");
		receiptEffect("posted", $("wb-receipt"));
		practiceNotice(draft.reference + " を転記しました。");
	}).focus();
	action("明細に戻る", () => {
		practiceState.stage = "items";
		savePractice();
		renderPractice();
	});
}
function practiceEvent() {
	return draftEvent(
		practiceState.draft,
		"FREE-" + (practiceState.events.length + 1),
	);
}
