// The user plays the named roles on one training ledger.
function verificationDesk(root, code, day, getLedger, apply, options = {}) {
	const requester = code === "F2547A",
		inbox = code === "F2728",
		outbox = code === "F2729";
	const actor = element("input", "");
	actor.value = options.actor || (requester ? "MIKA" : "REN");
	const find = element("form", "");
	find.className = "partner-filter";
	const search = element("button", "担当者で照会");
	find.append(
		glossaryField(requester ? "申請者" : "処理担当者", actor),
		search,
	);
	const hint = element("p", "");
	const explainDay = () => {
		hint.textContent =
			day +
			" 現在　" +
			(outbox
				? "担当した判定と転記結果を照会します。"
				: inbox
					? "証憑と申請額を照合し、承認または差戻しを行います。"
					: "申請後は担当者が判断するまで元帳に金額は入りません。");
	};
	explainDay();
	const panel = element("div", ""),
		message = element("p", ""),
		diagnosis = element("div", "");
	message.setAttribute("role", "status");
	const seal = element("span", "");
	seal.className = "bank-work-seal";
	seal.hidden = true;
	root.replaceChildren(hint, find, panel, seal, message, diagnosis);
	let selected = options.request || "",
		user = canon(actor.value),
		pending = false,
		dirty = false;
	function load() {
		const h = report(getLedger(), day, "journal-verification");
		return h.rows.map((row) =>
			Object.fromEntries(h.columns.map((key, i) => [key, row[i]])),
		);
	}
	function linesGrid(args) {
		const tokens = args.trim().split(/\s+/);
		const rows = [];
		for (let i = 0; i < tokens.length; i += 3)
			rows.push([
				tokens[i],
				tokens[i + 1] === "D" ? "借方" : "貸方",
				displayYen(tokens[i + 2]),
			]);
		return { columns: ["勘定・原価センタ", "貸借", "金額"], rows };
	}
	async function send(kind, args, request) {
		if (pending) return;
		pending = true;
		seal.hidden = true;
		panel.inert = true;
		message.textContent = "";
		try {
			const accepted = await apply(kind, args, day);
			if (!root.isConnected || !accepted) return;
			selected = request || accepted;
			const last = load()
				.filter((r) => r.request === selected)
				.at(-1);
			render();
			message.textContent = last
				? [last.event, last.status, last.reason, last.journal]
						.filter(Boolean)
						.join("　")
				: "";
			if (last?.reason === "PERIOD-CLOSED")
				addPeriodInquiry(diagnosis, getLedger, {
					posting: last.posting_day,
					asOf: last.action_day,
				});
			if (last?.status === "Posted") receiptEffect("posted", seal);
			else if (last && last.status !== "Failed") playDeskSound("confirmed");
			if (last?.status === "Failed")
				message.textContent += "　申請者が原因を確認して再申請してください。";
			actor.focus();
		} catch (err) {
			message.textContent = err.message || String(err);
		} finally {
			pending = false;
			panel.inert = false;
		}
	}
	function editor(row) {
		const draft = element("form", "");
		draft.className = "review-editor";
		draft.dataset.version = row?.event || "new";
		draft.oninput = () => {
			dirty = true;
		};
		draft.append(element("h3", row ? "修正して再申請" : "仕訳を申請"));
		const inputs = {};
		for (const [key, label, value] of [
			[
				"processor",
				"確認を依頼する担当者",
				row?.processor || (user === "REN" ? "MIKA" : "REN"),
			],
			["ref", "証憑参照", row?.reference || ""],
			["posting", "転記日", row?.posting_day || day],
			["doc", "証憑日", row?.document_day || day],
			[
				"lines",
				"仕訳明細（勘定 D/C 金額）",
				row?.line_args
					?.split(" ")
					.reduce((s, t, i) => s + (i ? (i % 3 ? " " : "\n") : "") + t, "") ||
					"",
			],
		]) {
			const input = element(key === "lines" ? "textarea" : "input", "");
			input.required = true;
			input.name = key;
			if (["posting", "doc"].includes(key)) input.type = "date";
			if (key === "lines") {
				input.rows = 3;
				input.placeholder = "5100.ASSY D 4500\n1000 C 4500";
			}
			input.value = value;
			inputs[key] = input;
			draft.append(
				glossaryField(
					label,
					input,
					{
						ref: "reference-document-number",
						posting: "posting-date",
						doc: "journal-entry-date",
					}[key],
				),
			);
		}
		if (!row && options.fb01)
			addButton(draft, "FB01 の入力内容を使う", () => {
				dirty = true;
				const d = options.fb01;
				inputs.posting.value = d.postingDate;
				inputs.doc.value = d.docDate;
				inputs.ref.value = d.reference;
				inputs.lines.value = d.lines
					.map(([pk, account, amount]) =>
						[account, pk === "40" ? "D" : "C", amount].join(" "),
					)
					.join("\n");
			});
		const button = element(
			"button",
			row ? "修正した仕訳を再申請" : "確認を依頼",
		);
		button.type = "submit";
		draft.append(button);
		draft.onsubmit = (e) => {
			e.preventDefault();
			const args = [
				user,
				canon(inputs.processor.value),
				inputs.posting.value,
				canon(inputs.ref.value),
				inputs.doc.value,
				...tokens(canon(inputs.lines.value)),
			];
			if (row) args.unshift(row.event);
			send(row ? "verify-resubmit" : "verify-submit", args, row?.request);
		};
		panel.append(draft);
	}
	function render() {
		diagnosis.replaceChildren();
		seal.hidden = true;
		dirty = false;
		panel.replaceChildren();
		const all = load(),
			current = new Map(all.map((r) => [r.request, r]));
		const visible = outbox
			? all.filter((r) => r.status !== "Submitted" && r.processor === user)
			: [...current.values()].filter((r) =>
					requester
						? r.requester === user
						: r.status === "Submitted" && r.processor === user,
				);
		const selector = element("select", "");
		selector.add(
			new Option(
				requester ? "新規申請" : outbox ? "判定を選択" : "申請を選択",
				"",
			),
		);
		for (const r of visible)
			selector.add(
				new Option(
					[r.request, r.reference, r.status, outbox ? r.event : ""]
						.filter(Boolean)
						.join("　"),
					outbox ? r.event : r.request,
				),
			);
		const row = visible.findLast((r) =>
			outbox
				? r.event === selected || r.request === selected
				: r.request === selected,
		);
		selected = row ? (outbox ? row.event : row.request) : "";
		selector.value = selected;
		options.remember?.({ actor: user, request: selected });
		panel.append(glossaryField(outbox ? "判定一覧" : "申請一覧", selector));
		selector.onchange = () => {
			selected = selector.value;
			message.textContent = "";
			render();
			panel.querySelector("select").focus();
		};
		if (!row) {
			if (requester) editor(null);
			else
				panel.append(
					element(
						"p",
						visible.length
							? "一覧から履歴を選んでください。"
							: "該当する記録はありません。",
					),
				);
			return;
		}
		panel.append(
			element("h3", row.reference + "　" + row.status),
			element(
				"p",
				"申請者 " +
					row.requester +
					"　処理担当 " +
					row.processor +
					"　転記日 " +
					row.posting_day +
					"　証憑日 " +
					row.document_day,
			),
		);
		drawGrid(linesGrid(row.line_args), panel);
		const hist = element("div", "");
		hist.className = "review-history";
		hist.append(element("h4", "申請履歴"));
		for (const event of all.filter((r) =>
			outbox ? r.submission === row.submission : r.request === selected,
		)) {
			const details = element("details", "");
			details.append(
				element(
					"summary",
					[event.action_day, event.status, event.event].join("　"),
				),
			);
			details.append(
				element(
					"p",
					[
						event.status === "Submitted" ? event.requester : event.processor,
						event.reference,
						"転記日 " + event.posting_day,
						event.reason,
					]
						.filter(Boolean)
						.join("　"),
				),
			);
			drawGrid(linesGrid(event.line_args), details);
			if (event.reason === "PERIOD-CLOSED")
				addPeriodInquiry(details, getLedger, {
					posting: event.posting_day,
					asOf: event.action_day,
				});
			if (event.journal)
				drawJournalEntry(
					details,
					journalEntry(getLedger(), event.journal, day),
				);
			hist.append(details);
		}
		panel.append(hist);
		if (inbox && row.status === "Submitted") {
			const actions = element("div", "");
			actions.className = "review-actions";
			const reason = element("select", "");
			for (const [v, t] of [
				["AMOUNT", "金額相違"],
				["ACCOUNT", "勘定相違"],
				["REFERENCE", "証憑参照の相違"],
			])
				reason.add(new Option(t, v));
			actions.append(glossaryField("差戻し理由", reason));
			addButton(actions, "差し戻す", () =>
				send(
					"verify-reject",
					[row.submission, user, reason.value],
					row.request,
				),
			);
			addButton(actions, "承認して転記", () =>
				send("verify-approve", [row.submission, user], row.request),
			);
			panel.append(actions);
		}
		if (requester && ["Rejected", "Failed"].includes(row.status)) editor(row);
	}
	find.onsubmit = (e) => {
		e.preventDefault();
		user = canon(actor.value);
		actor.value = user;
		selected = "";
		message.textContent = "";
		render();
	};
	root.refreshVerification = (newDay) => {
		const editor = panel.querySelector(".review-editor"),
			copy = dirty && editor ? new FormData(editor) : null,
			focus = document.activeElement?.name;
		if (newDay) {
			day = newDay;
			explainDay();
		}
		render();
		const next = panel.querySelector(".review-editor");
		if (copy && next?.dataset.version === editor.dataset.version) {
			for (const [key, value] of copy)
				next.elements.namedItem(key).value = value;
			dirty = true;
			if (focus) next.elements.namedItem(focus)?.focus({ preventScroll: true });
		}
	};
	render();
}

function showReviewLesson(config) {
	const pane = element("section", "");
	pane.id = "lesson-review-desk";
	$("screen").replaceChildren(
		element(
			"h3",
			config.code +
				"　" +
				{
					F2547A: "仕訳の申請",
					F2728: "処理担当の受信箱",
					F2729: "処理担当の送信箱",
				}[config.code],
		),
		pane,
	);
	verificationDesk(
		pane,
		config.code,
		config.day,
		() => db,
		async (kind, args) => {
			await submit([kind, ...args].join(" "));
			return null;
		},
		{ request: config.request || "" },
	);
}
function journalReviewSteps(c) {
	const briefs = {
		BOOT: "7月30日。工場の営業開始時に現預金100,000円を資本金として受け入れる。",
		"JV-731":
			"7月30日、申請者 MIKA。組立部門の手数料について、回付された起票票には借方 5100.ASSY・貸方 1000、各45,000円とある。証憑参照 FEE-731、証憑日・転記日は7月30日。REN に照会を依頼する。",
		"CHECK-1":
			"処理担当 REN。銀行通知 FEE-731 の引落額は4,500円。受信箱で提出版を読み、元資料との相違に応じて処理する。",
		"REV-2":
			"7月31日、申請者 MIKA。差戻しの理由を開き、組立部門の費用と預金を各4,500円に修正する。証憑日は7月30日、当初計上予定の転記日は7月31日。処理担当は REN。",
		"JUL-CLOSE":
			"7月31日の締めを記録する。この時点で費用の提出版は処理担当の受信箱にある。",
		"CHECK-2":
			"8月1日、処理担当 REN。修正版の金額は銀行通知と一致する。承認操作を行い、転記処理が返す状態と理由を読む。",
		"REV-3":
			"申請者 MIKA。工場では7月の締めが確定し、経理責任者が当件の8月1日付での計上を指示した。証憑日と金額を維持して転記日を直し、REN に再申請する。",
		"CHECK-3":
			"処理担当 REN。金額・原価センタ・転記日を訂正依頼と照合し、最終版を承認する。仕訳伝票番号を控える。",
	};
	const steps = c.events.map((line) => {
		const e = splitEvent(line),
			review = e.verb.startsWith("verify-");
		const code = ["verify-submit", "verify-resubmit"].includes(e.verb)
			? "F2547A"
			: "F2728";
		const task = step(
			operations[e.verb][0],
			briefs[e.id],
			review ? "画面で操作、または業務コマンド" : "業務コマンド",
			review
				? "申請者は F2547A で編集する。処理担当は F2728 で判断し、F2729 で結果を読む。受付番号 " +
						e.id +
						"、操作日 " +
						e.date +
						"。"
				: e.verb === "close"
					? "CLOSE を入力して当月を締める。"
					: "CAPITAL 100000 を入力する。",
			(raw) => {
				const [verb, ...args] = action(raw);
				must(
					verb === e.verb && canon(args.join(" ")) === canon(e.args.join(" ")),
					"操作・担当者・基準日・金額を作業票と照合してください。",
				);
				return {
					event: line,
					message: e.id + " を記録しました。",
					reviewEvent: review ? e.id : null,
				};
			},
		);
		if (review)
			task.reviewDesk = {
				code,
				day: e.date,
				request: e.verb === "verify-submit" ? "" : "JV-731",
			};
		return task;
	});
	const dispatch = c.dispatch;
	steps.push(
		step(
			"審査履歴を照会する",
			"8月1日の引継ぎに使う審査履歴を開け。",
			"REPORT 日付 帳票",
			"REPORT 2026-08-01 journal-verification",
			(raw, env) => {
				must(
					canon(raw) === "REPORT " + dispatch.date + " JOURNAL-VERIFICATION",
					"操作日と帳票名を確認してください。",
				);
				return { grid: report(env.db, dispatch.date, dispatch.report) };
			},
		),
	);
	steps.push({
		...step(
			"転記された仕訳を引き継ぐ",
			dispatch.question,
			"仕訳伝票番号",
			"処理担当の送信箱で Posted の行を展開すると、仕訳明細と伝票番号を照会できる。",
			(raw, env) => {
				const rows = report(
					env.db,
					dispatch.date,
					"journal-verification",
				).rows.filter((r) => r[4] === "Posted");
				must(
					rows.length === 1 && canon(raw) === rows[0][12],
					"受付番号と元帳の仕訳番号を照合してください。",
				);
				return {
					message:
						rows[0][12] + "　組立部門の手数料4,500円を一度転記しました。",
					showDoc: rows[0][12],
				};
			},
		),
		reviewDesk: { code: "F2729", day: dispatch.date, request: "JV-731" },
	});
	steps.push({
		...step(
			"失敗時点の月末締めを特定する",
			"CHECK-2 で転記できなかった7月31日付の仕訳を F2293 で調べる。照会の基準日を7月30日と8月1日に切り替え、後者で対象日を初めて締めた伝票番号を報告する。",
			"月末締めの伝票番号",
			"調べる転記日は同じまま、照会の基準日だけを変える。閉鎖の根拠は月末締めの履歴から開ける。",
			(raw, env) => {
				const info = periodInquiry(env.db, "2026-07-31", "2026-08-01");
				must(
					info.coveringClose && canon(raw) === info.coveringClose.id,
					"期間の状態と、対象日を締めた伝票番号を確認してください。",
				);
				return {
					message:
						info.coveringClose.id +
						" で7月までの転記が閉じました。締め伝票と失敗した判定 CHECK-2 は別の業務記録です。",
					grid: info.history,
				};
			},
		),
		periodScope: { posting: "2026-07-31", asOf: "2026-07-30" },
	});
	return steps;
}
