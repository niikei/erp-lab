const paymentDecisions = {
	"due-before-next-run": "次回支払日前に期日到来",
	"discount-expires": "次回支払日前に割引期限到来",
	"credit-offset": "全額充当・消込",
	blocked: "支払保留",
	wait: "次回以降",
	"review-rounding": "端数を要確認",
};

function paymentSelection(args, defaultDay) {
	const [proposal = "*", asOf = defaultDay] = args;
	must(
		args.length <= 2 && calendarDate(asOf),
		"支払案ID（全件は *）、基準日 YYYY-MM-DD の順に入力してください。",
	);
	return { proposal, asOf };
}

function paymentWorklist(target, getLedger, code, scope, onSearch) {
	const { proposal, asOf } = scope;
	const form = element("form", "");
	form.className = "partner-filter";
	const plan = element("input", "");
	plan.value = proposal === "*" ? "" : proposal;
	plan.placeholder = "全件";
	const choices = element("datalist", "");
	choices.id = target.id + "-plan-choices";
	plan.setAttribute("list", choices.id);
	const date = element("input", "");
	date.type = "date";
	date.value = asOf;
	date.required = true;
	const submit = element("button", "照会");
	submit.type = "submit";
	form.append(
		glossaryField("支払案ID", plan, "payment-proposal"),
		choices,
		glossaryField("基準日", date, "key-date"),
		submit,
	);
	form.onsubmit = (e) => {
		e.preventDefault();
		onSearch([plan.value.trim() || "*", date.value]);
	};
	const content = element("div", "");
	content.className = "partner-lines";
	target.replaceChildren(form, content);
	const reason = element("select", "");
	if (code === "F6782") {
		reason.add(new Option("すべて", ""));
		for (const [key, label] of Object.entries(paymentDecisions))
			reason.add(new Option(label, key));
		content.before(glossaryField("選定理由", reason));
		reason.onchange = refresh;
	}
	function refresh() {
		if (!target.contains(content)) return;
		const expanded = new Set(
			Array.from(
				content.querySelectorAll("details[open]"),
				(d) => d.dataset.trace,
			),
		);
		const focused = document.activeElement?.closest("details");
		const restore = content.contains(focused) ? focused?.dataset.trace : null;
		const rows = reportRows(getLedger(), asOf, "payment-evidence");
		const plans = new Map();
		for (const row of rows) {
			if (!plans.has(row.proposal)) plans.set(row.proposal, []);
			plans.get(row.proposal).push(row);
		}
		choices.replaceChildren(
			...Array.from(plans.keys(), (id) => new Option(id, id)),
		);
		content.replaceChildren();
		for (const [id, items] of plans) {
			if (proposal !== "*" && id !== proposal) continue;
			const visible = reason.value
				? items.filter((row) => row.disposition === reason.value)
				: items;
			if (!visible.length) continue;
			const first = items[0];
			const total = items.reduce(
				(sum, r) => sum + BigInt(r.proposed_cash_JPY),
				0n,
			);
			const section = element("section", "");
			section.className = "partner-lines";
			section.append(
				element(
					"h3",
					id +
						"　" +
						first.supplier +
						"　" +
						(first.payment_run ? "実行済" : "実行前"),
				),
				element(
					"p",
					"作成日 " +
						first.day +
						"　次回支払日 " +
						first.next_run +
						"　案の予定総額 " +
						displayYen(total),
				),
			);
			for (const row of visible) {
				const card = element("article", "");
				card.className = "partner-line";
				card.dataset.invoice = row.invoice;
				const decision = paymentDecisions[row.disposition] || row.disposition;
				card.append(
					element("strong", row.invoice + "　" + decision),
					element(
						"p",
						"期日 " +
							row.due +
							"　請求 " +
							displayYen(row.face_JPY) +
							"　充当額 " +
							displayYen(row.credit_JPY) +
							"　提示割引 " +
							displayYen(row.offered_discount_JPY) +
							"　支払予定 " +
							displayYen(row.proposed_cash_JPY),
					),
				);
				if (code === "F6782" || row.control_reason)
					card.append(
						element(
							"p",
							"選定記録　" +
								row.disposition +
								(row.control_reason ? "　" + row.control_reason : ""),
						),
					);
				if (row.payment)
					card.append(
						element(
							"p",
							row.book_movement_JPY === ""
								? "預金仕訳なし"
								: "この請求の預金仕訳 " +
										displayYen(row.book_movement_JPY) +
										(row.bank_line
											? "　照合先の銀行明細総額 " +
												displayYen(row.bank_amount_JPY) +
												"　参照 " +
												row.bank_reference
											: "　銀行明細と未照合"),
						),
					);
				for (const [label, doc] of [
					["請求伝票", row.invoice],
					...JSON.parse(row.offset_docs).map((note) => ["相殺伝票", note]),
					["支払制御", row.block_doc],
					["割引条件", row.terms_doc],
					["支払案", id],
					["支払実行", row.payment_run],
					["消込伝票", row.payment],
					["銀行明細", row.bank_line],
					["銀行照合", row.match_id],
				]) {
					if (!doc) continue;
					const key = JSON.stringify([id, row.invoice, label, doc]);
					card.append(
						documentTraceDetails(
							getLedger,
							asOf,
							label,
							doc,
							key,
							expanded.has(key),
						),
					);
				}
				section.append(card);
			}
			content.append(section);
		}
		if (!content.childElementCount)
			content.append(
				element(
					"p",
					asOf +
						(reason.value
							? " 現在、この選定理由に該当する明細はありません。"
							: " 現在、該当する支払案はありません。"),
				),
			);
		if (restore)
			Array.from(content.querySelectorAll("details"))
				.find((d) => d.dataset.trace === restore)
				?.querySelector("summary")
				?.focus({ preventScroll: true });
	}
	target.refreshPaymentEvidence = refresh;
	refresh();
}

function showPaymentLesson(code, args) {
	const scope = paymentSelection(args, "2026-04-30");
	const pane = element("section", "");
	pane.id = "payment-investigation";
	pane.dataset.scope = JSON.stringify({ code, ...scope });
	$("screen").replaceChildren(
		element("h3", code + "　" + companyFunctions[code][0]),
		pane,
	);
	paymentWorklist(
		pane,
		() => db,
		code,
		scope,
		(options) => submit([code, ...options].join(" ")),
	);
}

function paymentReviewSteps() {
	function inspect(title, brief, prompt, hint, code, asOf, answer) {
		return {
			...step(title, brief, prompt, hint, (raw, env) => {
				const selected = $("payment-investigation")?.dataset.scope;
				must(
					selected &&
						eq(JSON.parse(selected), { code, proposal: "PLAN", asOf }),
					"先に指定の支払案と基準日を照会してください。",
				);
				const rows = reportRows(env.db, asOf, "payment-evidence").filter(
					(r) => r.proposal === "PLAN",
				);
				const expected = answer(rows).join(" ");
				must(
					canon(raw) === canon(expected),
					"請求番号、金額の符号、基準日現在の証憑を確認してください。",
				);
				return { message: asOf + "　" + expected };
			}),
			paymentDesk: code,
		};
	}
	const first = "2026-04-10";
	return [
		inspect(
			"検収待ちの請求を特定する",
			"仕入先 RIM から「期日を過ぎた請求が振り込まれていない」と連絡があった。4月10日の案 PLAN を F6782 で照会し、保留を記録した伝票番号と、その伝票に残る理由を答えよ。",
			"保留伝票　理由",
			"取引コード欄に F6782 PLAN 2026-04-10 と入力する。支払制御を開くと当時の記録が読める。",
			"F6782",
			first,
			(rows) => {
				const held = rows.find((r) => r.disposition === "blocked");
				return [held.block_doc, held.control_reason];
			},
		),
		inspect(
			"期限前に払った一件を検算する",
			"F0770 で4月10日の PLAN を開く。満期より早く払った請求について、差し引いた貸方票の番号、適用できた割引額、実際の支払額を順に答えよ。金額は正の円額で記す。",
			"貸方票　割引額　支払額",
			"貸方票を反映した残額に割引率を掛ける。支払実行後の預金仕訳と照合する。",
			"F0770",
			first,
			(rows) => {
				const early = rows.find((r) => r.disposition === "discount-expires");
				return [
					JSON.parse(early.offset_docs)[0],
					early.offered_discount_JPY,
					String(-BigInt(early.book_movement_JPY)),
				];
			},
		),
		inspect(
			"予定額が零の二件を見分ける",
			"F0770 で4月10日の PLAN を照会する。貸方票で全額相殺した消込伝票と、次回の支払日まで待つことにした請求番号を答えよ。",
			"全額相殺の消込伝票　次回払いの請求",
			"両方とも出金額は0円である。どちらに消込伝票があるか。",
			"F0770",
			first,
			(rows) => [
				rows.find((r) => r.disposition === "credit-offset").payment,
				rows.find((r) => r.disposition === "wait").invoice,
			],
		),
		inspect(
			"一行の銀行明細を引き継ぐ",
			"資金担当から「通帳の引落は一行だが、預金仕訳は何件か」と聞かれた。F0770 で4月11日現在の PLAN を開き、銀行明細の参照、対応する預金仕訳の件数、出金を負とした合計額を答えよ。",
			"銀行参照　仕訳件数　合計額",
			"同じ銀行明細に照合された預金仕訳を集める。照合伝票を開くと、元伝票を一緒に確認できる。",
			"F0770",
			"2026-04-11",
			(rows) => {
				const reference = rows.find((r) => r.bank_line);
				const matched = rows.filter((r) => r.bank_line === reference.bank_line);
				return [
					reference.bank_reference,
					matched.length,
					matched.reduce((sum, r) => sum + BigInt(r.book_movement_JPY), 0n),
				];
			},
		),
	];
}
