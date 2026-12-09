const glListCodes = ["FBL3N", "F2217"];
function glSelection(args, defaultDay) {
	const [account = "2100", ...rest] = args;
	must(/^\d{4}$/.test(account), "G/L 勘定は4桁で指定してください。");
	const status = /^(ALL|OPEN|CLEARED)$/i.test(rest[0] || "")
		? rest.shift().toUpperCase()
		: "ALL";
	must(
		status === "ALL" || account === "2100",
		"教材で G/L 未消込管理を行う勘定は 2100 です。得意先・仕入先は FBL5N・FBL1N から照会できます。",
	);
	const range = /^\d{4}-/.test(rest[0] || "")
		? rest.shift().split("..")
		: [defaultDay];
	const day = range.at(-1),
		from = range.length === 2 ? range[0] : "";
	must(
		range.length <= 2 && range.every(calendarDate) && (!from || from <= day),
		"基準日または転記日範囲 YYYY-MM-DD..YYYY-MM-DD を入力してください。",
	);
	const ledger = /^(0L|MG)$/i.test(rest[0] || "")
		? rest.shift().toUpperCase()
		: "0L";
	const po = rest.shift() || "";
	must(
		!rest.length &&
			(!po || (account === "2100" && /^[A-Za-z0-9._-]{1,64}$/.test(po))),
		"元帳に続けて発注番号を一つ指定できます（勘定 2100）。",
	);
	return { account, status, day, from, ledger, po };
}
function glArgs(scope) {
	return [
		scope.account,
		scope.status,
		scope.from ? scope.from + ".." + scope.day : scope.day,
		scope.ledger,
		scope.po,
	].filter(Boolean);
}
function glRows(db, scope) {
	return queryRows(db, "/api/gl-items", {
		code: scope.account,
		status: scope.status,
		day: scope.day,
		ledger: scope.ledger,
		...(scope.from ? { from: scope.from } : {}),
		...(scope.po ? { po: scope.po } : {}),
	});
}
function glSelect(choices, value) {
	const input = element("select", "");
	for (const [id, label] of choices) input.add(new Option(label, id));
	input.value = value;
	return input;
}
function glDate(value, required) {
	const input = element("input", "");
	input.type = "date";
	input.value = value;
	input.required = required;
	return input;
}
function glWorklist(root, getLedger, company, scope, search) {
	const chart = reportRows(getLedger(), scope.day, "fiscal", {
		ledger: scope.ledger,
	}).filter((r) => /^\d{4}$/.test(r.code));
	const account = glSelect(
		chart.map((r) => [r.code, r.code + "　" + r.account]),
		scope.account,
	);
	const status = glSelect(
		[
			["ALL", "全明細"],
			["OPEN", "未消込"],
			["CLEARED", "消込済"],
		],
		scope.status,
	);
	const ledger = glSelect(
		[
			["0L", "0L"],
			["MG", "MG"],
		],
		scope.ledger,
	);
	const start = glDate(scope.from, false),
		end = glDate(scope.day, true);
	const po = element("input", "");
	po.value = scope.po;
	function controls() {
		const managed = account.value === "2100";
		if (!managed) {
			status.value = "ALL";
			po.value = "";
		}
		status.disabled = po.disabled = !managed;
	}
	account.onchange = controls;
	controls();
	const form = element("form", "");
	form.className = "partner-filter";
	const show = element("button", "照会");
	show.type = "submit";
	form.append(
		glossaryField("G/L 勘定", account, "general-ledger-account"),
		glossaryField("状態", status, "open-item"),
		glossaryField("転記日（開始）", start, "posting-date"),
		glossaryField("基準日", end, "key-date"),
		glossaryField("元帳", ledger, "ledger"),
		glossaryField("発注番号", po, "purchase-order"),
		show,
	);
	form.onsubmit = async (e) => {
		e.preventDefault();
		await search(
			glArgs({
				account: account.value,
				status: status.value,
				from: start.value,
				day: end.value,
				ledger: ledger.value,
				po: po.value.trim(),
			}),
		);
		$(root.id)?.querySelector(".gl-result h3")?.focus();
	};
	const result = element("section", "");
	result.className = "gl-result";
	root.replaceChildren(form, result);
	function refresh() {
		const rows = glRows(getLedger(), scope);
		const opened = new Set(
			Array.from(
				result.querySelectorAll("details[open]"),
				(d) => d.dataset.trace,
			),
		);
		const focus = result.contains(document.activeElement)
			? document.activeElement.closest("details")?.dataset.trace
			: null;
		const heading = element(
			"h3",
			[company, scope.ledger, scope.account, scope.day + " 現在"].join("　"),
		);
		heading.tabIndex = -1;
		const totals = (field) =>
			displayYen(rows.reduce((sum, r) => sum + BigInt(r[field]), 0n));
		result.replaceChildren(
			heading,
			element(
				"p",
				rows.length +
					" 件　借方取引高 " +
					totals("debit_JPY") +
					"　貸方取引高 " +
					totals("journal_credit_JPY") +
					"　選択明細の純額 " +
					totals("debit_minus_credit"),
			),
		);
		for (const row of rows) {
			const key = JSON.stringify([row.doc, row.ordinal]);
			const label = [
				row.day,
				"行 " + row.ordinal,
				row.po,
				{ Open: "未消込", Cleared: "消込済" }[row.status],
				"借方正 " + displayYen(row.debit_minus_credit),
			]
				.filter(Boolean)
				.join("　");
			const detail = documentTraceDetails(
				getLedger,
				scope.day,
				label,
				row.doc,
				key,
				opened.has(key),
			);
			result.append(detail);
			if (row.clearing || row.reset) {
				const id = row.clearing || row.reset,
					at = row.clearing_date || row.reset_date,
					ref = JSON.stringify([row.doc, row.ordinal, id]);
				const history = documentTraceDetails(
					getLedger,
					scope.day,
					(row.clearing ? "消込 " : "消込取消 ") + at + "　" + row.doc,
					id,
					ref,
					opened.has(ref),
				);
				result.append(history);
			}
		}
		if (focus)
			Array.from(result.querySelectorAll("details"))
				.find((d) => d.dataset.trace === focus)
				?.querySelector("summary")
				?.focus({ preventScroll: true });
	}
	root.refreshGl = refresh;
	refresh();
}

function glClearDesk(root, getLedger, company, day, initialPo, post) {
	let selected = initialPo,
		snapshot = null,
		submitting = false;
	const choose = element("select", ""),
		test = element("button", "テスト実行"),
		commit = element("button", "この明細を消し込む");
	const form = element("form", "");
	form.className = "partner-filter";
	test.type = "submit";
	commit.type = "button";
	form.append(
		glossaryField("発注番号", choose, "purchase-order"),
		test,
		commit,
	);
	const summary = element("p", ""),
		evidence = element("section", ""),
		message = element("p", "");
	message.setAttribute("role", "status");
	const title = element("h3", company + "　2100 GR/IR　" + day);
	root.replaceChildren(title, form, summary, evidence, message);
	function read(db, po) {
		return glRows(db, {
			account: "2100",
			day,
			status: "OPEN",
			ledger: "0L",
			po,
		}).map((r) => [
			r.doc,
			r.ordinal,
			r.debit_minus_credit,
			r.reset,
			r.reset_date,
		]);
	}
	function refresh() {
		const groups = reportRows(getLedger(), day, "gl-clear-proposal");
		choose.replaceChildren(new Option("発注明細を選択", ""));
		for (const g of groups)
			choose.add(
				new Option(
					g.po +
						"　" +
						(g.status === "Ready" ? "消込可" : "差額あり") +
						"　" +
						displayYen(g.signed_JPY),
					g.po,
				),
			);
		choose.value = selected;
		const g = groups.find((g) => g.po === selected);
		if (
			snapshot &&
			(!g || JSON.stringify(read(getLedger(), selected)) !== snapshot)
		) {
			snapshot = null;
			evidence.replaceChildren();
			message.textContent =
				"参照した明細が変わりました。もう一度テスト実行してください。";
		}
		if (snapshot) {
			try {
				getLedger().change(
					"/api/simulate",
					JSON.stringify([day, "SIM-" + handbookId(), "gl-clear", selected]),
				);
			} catch (err) {
				snapshot = null;
				const reason = err.message || String(err);
				message.textContent = reason.includes("nonzero balance")
					? "差額が残るため、この発注明細を消し込めません。"
					: reason.includes("closed period or posting precedes latest event")
						? "締め済期間または最終転記日より前の日付です。業務日を確認してください。"
						: reason;
			}
		}
		summary.textContent = g
			? [
					g.po,
					g.item_count + "件",
					"借方 " + displayYen(g.debit_JPY),
					"貸方 " + displayYen(g.journal_credit_JPY),
					"差額 " + displayYen(g.signed_JPY),
				].join("　")
			: selected
				? selected + " の未消込明細は0件です。"
				: "未消込の発注明細　" + groups.length + "件";
		test.disabled = !g || submitting;
		commit.hidden = !snapshot || g?.status !== "Ready";
		commit.disabled = submitting;
	}
	choose.onchange = () => {
		selected = choose.value;
		snapshot = null;
		evidence.replaceChildren();
		message.textContent = "";
		refresh();
	};
	form.onsubmit = (e) => {
		e.preventDefault();
		const rows = read(getLedger(), selected);
		snapshot = JSON.stringify(rows);
		evidence.replaceChildren();
		for (const [doc, n, value] of rows)
			evidence.append(
				documentTraceDetails(
					getLedger,
					day,
					"行 " + n + "　借方正 " + displayYen(value),
					doc,
					doc + "#" + n,
					false,
				),
			);
		refresh();
		if (!commit.hidden) {
			message.textContent =
				"差額は0円です。消込対象の伝票と行番号を確認してください。";
			commit.focus();
		}
	};
	commit.onclick = async () => {
		if (submitting || !snapshot) return;
		const group = selected,
			reviewed = snapshot;
		submitting = true;
		refresh();
		try {
			const id = await post(
				group,
				(db) =>
					must(
						JSON.stringify(read(db, group)) === reviewed,
						"参照した明細が変わりました。再度テスト実行してください。",
					),
				day,
			);
			snapshot = null;
			evidence.replaceChildren();
			message.textContent = id + " で消し込みました。仕訳の増減は0行です。";
			playDeskSound("confirmed");
			choose.focus();
		} catch (err) {
			snapshot = null;
			evidence.replaceChildren();
			message.textContent = err.message;
		} finally {
			submitting = false;
			refresh();
		}
	};
	root.setGlDay = (at) => {
		if (at === day) return;
		day = at;
		snapshot = null;
		evidence.replaceChildren();
		message.textContent = "";
		title.textContent = company + "　2100 GR/IR　" + day;
		refresh();
	};
	root.refreshGl = refresh;
	refresh();
}

function glLessonView(task, code, args) {
	const root = element("section", "");
	root.id = "gl-investigation";
	$("screen").replaceChildren(element("h3", code + "　総勘定元帳"), root);
	if (code === "F.13") {
		const chosen = args[0] || "PO-A";
		must(args.length <= 1, "発注番号を一つ指定してください。");
		glClearDesk(
			root,
			() => db,
			"L001",
			task.day,
			chosen,
			async (po, check) => {
				must(
					task.posting && po === "PO-A",
					"作業票が指定した発注をテスト実行してください。",
				);
				check(db);
				root.dataset.reviewed = po;
				await submit("gl-clear " + po);
				return task.posting;
			},
		);
	} else {
		const scope = glSelection(args, task.day);
		root.dataset.scope = JSON.stringify(scope);
		glWorklist(
			root,
			() => db,
			"L001",
			scope,
			(opts) => submit([code, ...opts].join(" ")),
		);
	}
}
function glLessonSteps() {
	function examine(title, day, status, brief, prompt, hint, expected) {
		return {
			...step(title, brief, prompt, hint, (raw, env) => {
				const data = $("gl-investigation")?.dataset.scope;
				const scope = data && JSON.parse(data);
				must(
					scope &&
						scope.day === day &&
						scope.status === status &&
						scope.account === "2100" &&
						scope.po === "PO-A" &&
						!scope.from &&
						scope.ledger === "0L",
					"先に指定の基準日・状態・発注番号で勘定 2100 を照会してください。",
				);
				const answer = expected(glRows(env.db, scope)).join(" ");
				must(
					canon(raw) === canon(answer),
					"明細の件数、借貸の表示、消込の伝票番号を照合してください。",
				);
				return { message: day + "　" + answer };
			}),
			glTask: { day },
		};
	}
	function clear(day, doc) {
		return {
			...step(
				doc + "　発注単位で消し込む",
				"発注 PO-A の対象明細をテスト実行で確認し、消込を実行せよ。PO-B には未請求の入庫が残る。",
				"F.13 PO-A",
				"発注明細を選んでテスト実行し、対象五行を調べてから消込を確定する。",
				(raw) => {
					must(
						canon(raw) === "GL-CLEAR PO-A" &&
							$("gl-investigation")?.dataset.reviewed === "PO-A",
						"F.13 のテスト実行で対象を確認してから確定してください。",
					);
					return {
						event: day + " " + doc + " gl-clear PO-A",
						showDoc: doc,
						message: doc + " に対象行を記録しました。",
					};
				},
			),
			glTask: { day, posting: doc },
		};
	}
	const sum = (rows, key) => rows.reduce((a, r) => a + BigInt(r[key]), 0n);
	return [
		examine(
			"純額が零の未消込行",
			"2026-07-31",
			"OPEN",
			"7月31日の PO-A の未消込行を調べよ。件数、借方取引高、貸方取引高、借方正の純額を順に答えよ。",
			"件数　借方　貸方　純額",
			"F2217 2100 OPEN 2026-07-31 0L PO-A を実行する。",
			(r) => [
				r.length,
				sum(r, "debit_JPY"),
				sum(r, "journal_credit_JPY"),
				sum(r, "debit_minus_credit"),
			],
		),
		clear("2026-08-01", "CLR-A"),
		examine(
			"入庫伝票から消込の証跡へ",
			"2026-08-01",
			"CLEARED",
			"PO-A の消込済明細を開く。入庫と請求に共通の消込伝票、その日付、対象件数を答えよ。",
			"消込伝票　消込日　件数",
			"FBL3N 2100 CLEARED 2026-08-01 0L PO-A。消込の行を開くと参照元の五伝票を確認できる。",
			(r) => [r[0].clearing, r[0].clearing_date, r.length],
		),
		{
			...step(
				"消込だけを取り消す",
				"倉庫から検品の依頼 CHECK-DELIVERY を受けた。8月3日付で CLR-A の消込を取り消せ。",
				"FBRA 消込伝票 取消根拠",
				"教材の G/L 消込取消は、元伝票とその金額を保ったまま対象行を未消込に戻す。",
				(raw) => {
					must(
						canon(raw) === "FBRA CLR-A CHECK-DELIVERY",
						"FBRA に元の消込伝票と検品の依頼番号を指定してください。",
					);
					return {
						event: "2026-08-03 RESET-A gl-reset CLR-A CHECK-DELIVERY",
						showDoc: "RESET-A",
						message: "消込を取り消しました。",
					};
				},
			),
			glTask: { day: "2026-08-03" },
		},
		examine(
			"取消日の状態を説明する",
			"2026-08-03",
			"OPEN",
			"検品担当へ PO-A の未消込件数、借方正の純額、消込を取り消した伝票番号を伝えよ。",
			"件数　純額　取消伝票",
			"F2217 2100 OPEN 2026-08-03 0L PO-A。過去の基準日も再照会できる。",
			(r) => [r.length, sum(r, "debit_minus_credit"), r[0].reset],
		),
		clear("2026-08-04", "CLR-A2"),
	];
}
