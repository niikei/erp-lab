function purchaseSelection(args, defaultDay) {
	const [po = "*", asOf = defaultDay] = args;
	must(
		args.length <= 2 &&
			(po === "*" || /^[A-Za-z0-9._-]{1,64}$/.test(po)) &&
			calendarDate(asOf),
		"ME23N 発注番号 [基準日 YYYY-MM-DD] の順に指定してください。全件を照会する場合は * を入力します。",
	);
	return { po, asOf };
}

function purchaseDesk(target, getLedger, company, { po, asOf }, onSearch) {
	const form = element("form", "");
	form.className = "partner-filter";
	const field = element("input", "");
	field.value = po;
	field.autocomplete = "off";
	field.spellcheck = false;
	const date = element("input", "");
	date.type = "date";
	date.required = true;
	date.value = asOf;
	const run = element("button", "照会");
	run.type = "submit";
	form.append(
		glossaryField("発注番号", field, "purchase-order"),
		glossaryField("基準日", date, "key-date"),
		run,
	);
	async function search(order, day) {
		await onSearch([order, day]);
		const next = $(target.id);
		if (!next || next === target || !next.checkVisibility()) return;
		const heading = next.querySelector(".purchase-results h3");
		if (heading) {
			heading.tabIndex = -1;
			heading.focus();
		}
	}
	form.onsubmit = (e) => {
		e.preventDefault();
		search(field.value.trim() || "*", date.value);
	};
	const results = element("section", "");
	results.className = "purchase-results";
	target.replaceChildren(form, results);
	function refresh() {
		const open = new Set(
			Array.from(
				results.querySelectorAll("details[open]"),
				(d) => d.dataset.trace,
			),
		);
		const focused = document.activeElement;
		const focusKey = results.contains(focused)
			? focused.closest("[data-trace]")?.dataset.trace
			: null;
		delete results.dataset.order;
		results.replaceChildren(element("h3", company + "　" + asOf + " 現在"));
		const orders = reportRows(getLedger(), asOf, "purchases");
		const exact = orders.find((o) => o.po === po);
		const candidates = exact
			? [exact]
			: orders.filter((o) => po === "*" || canon(o.po) === canon(po));
		if (!candidates.length) {
			results.append(
				element("p", "この会社で基準日までに登録された該当発注はありません。"),
			);
			return;
		}
		if (po === "*" || candidates.length > 1) {
			if (po !== "*")
				results.append(
					element(
						"p",
						"大文字・小文字の異なる発注があります。原票どおりの番号を選んでください。",
					),
				);
			for (const row of candidates) {
				const button = addButton(
					results,
					[row.po, row.vendor, row.sku, "発注 " + row.ordered + " 個"].join(
						"　",
					),
					() => search(row.po, asOf),
				);
				button.dataset.trace = row.po;
			}
		} else {
			const row = candidates[0];
			results.dataset.order = row.po;
			results.append(element("h4", [row.po, row.vendor, row.sku].join("　")));
			const amounts = element("dl", "");
			amounts.className = "purchase-quantities";
			for (const [label, value] of [
				["発注", row.ordered],
				["入庫済", row.received],
				["請求済", row.invoiced],
				["未入庫", row.pending_delivery],
				["入庫済・請求待ち", row.pending_invoice],
			]) {
				const pair = element("div", "");
				pair.append(element("dt", label), element("dd", value + " 個"));
				amounts.append(pair);
			}
			results.append(
				amounts,
				element(
					"p",
					"発注単価　" +
						displayYen(row.order_unit_JPY) +
						"　GR/IR 貸方残高　" +
						displayYen(
							BigInt(row.pending_invoice) * BigInt(row.order_unit_JPY),
						),
				),
			);
			results.append(
				documentTraceDetails(
					getLedger,
					asOf,
					"発注伝票",
					row.po,
					row.po,
					open.has(row.po),
				),
			);
			const history = reportRows(getLedger(), asOf, "purchase-history", {
				po: row.po,
			});
			results.append(element("h4", "発注履歴　" + history.length + " 行"));
			if (!history.length)
				results.append(element("p", "この基準日までに入庫はありません。"));
			for (const event of history) {
				const block = element("article", "");
				const type = {
					receive: "入庫",
					bill: "請求",
					"bill-part": "請求",
					"grir-maintain": "GR/IR 整備",
					"grir-cancel": "整備取消",
				}[event.kind];
				const fact = [
					event.day,
					type + "　" + event.doc,
					"入庫参照　" + event.receipt,
				].join("　");
				block.append(element("strong", fact));
				const quantity =
					event.kind === "receive"
						? event.received
						: event.kind.startsWith("bill")
							? event.invoiced
							: event.maintained;
				block.append(
					element(
						"p",
						"数量 " +
							quantity +
							" 個　この入庫の残数量 " +
							event.receipt_outstanding +
							" 個　GR/IR 貸方増減 " +
							displayYen(event.grir_credit_change_JPY),
					),
				);
				if (event.invoice_net_JPY !== "") {
					block.append(
						element(
							"p",
							"請求税抜 " +
								displayYen(event.invoice_net_JPY) +
								"　発注単価との差額 " +
								displayYen(event.variance_JPY) +
								"　受理時の支払保留 " +
								(event.initial_block || "なし"),
						),
					);
				}
				const key = JSON.stringify([event.doc, event.receipt]);
				block.append(
					documentTraceDetails(
						getLedger,
						asOf,
						"伝票を照会",
						event.doc,
						key,
						open.has(key),
					),
				);
				results.append(block);
			}
		}
		if (focusKey) {
			const node = Array.from(results.querySelectorAll("[data-trace]")).find(
				(el) => el.dataset.trace === focusKey,
			);
			(node?.querySelector("summary") || node)?.focus({ preventScroll: true });
		}
	}
	target.refreshPurchase = refresh;
	refresh();
}

function showPurchaseLesson(args) {
	const scope = purchaseSelection(args, "2026-07-31");
	const panel = element("section", "");
	panel.id = "purchase-investigation";
	panel.dataset.scope = JSON.stringify(scope);
	$("screen").replaceChildren(element("h3", "ME23N　購買発注照会"), panel);
	purchaseDesk(
		panel,
		() => db,
		"L001",
		scope,
		(opts) => submit(["ME23N", ...opts].join(" ")),
	);
}

function purchaseLessonSteps() {
	function inquire(title, brief, prompt, hint, asOf, answer) {
		return {
			...step(title, brief, prompt, hint, (raw, env) => {
				const view = $("purchase-investigation");
				must(
					view?.querySelector(".purchase-results")?.dataset.order === "PO-7" &&
						JSON.parse(view.dataset.scope).asOf === asOf,
					"先に指定された発注と基準日で履歴を開いてください。",
				);
				const order = reportRows(env.db, asOf, "purchases").find(
					(r) => r.po === "PO-7",
				);
				const events = reportRows(env.db, asOf, "purchase-history", {
					po: order.po,
				});
				const expected = answer(order, events).join(" ");
				must(
					canon(raw) === canon(expected),
					"入庫参照と基準日を確認し、発注価格での GR/IR と税抜請求額を区別してください。",
				);
				return { message: [order.po, asOf, expected].join("　") };
			}),
			purchaseDesk: true,
		};
	}
	return [
		inquire(
			"最初の荷受けを照合する",
			"車輪十個の発注 PO-7 について、7月5日までの入庫数、未入庫数、GR/IR の貸方増加額を報告せよ。",
			"入庫数　未入庫数　貸方増加額",
			"ME23N PO-7 2026-07-05 で入庫 DOCK-1 を開ける。",
			"2026-07-05",
			(o, e) => [o.received, o.pending_delivery, e[0].grir_credit_change_JPY],
		),
		inquire(
			"7月末の未請求分を入庫別に分ける",
			"7月31日時点で入庫 DOCK-1、DOCK-2 の順に請求待ちの個数を答え、発注全体の GR/IR 貸方残高を求めよ。",
			"DOCK-1 の個数　DOCK-2 の個数　残高",
			"各入庫に対応する最後の履歴行に、その時点の残数量がある。",
			"2026-07-31",
			(o, e) =>
				["DOCK-1", "DOCK-2"]
					.map(
						(id) =>
							e.filter((r) => r.receipt === id).at(-1).receipt_outstanding,
					)
					.concat(BigInt(o.pending_invoice) * BigInt(o.order_unit_JPY)),
		),
		inquire(
			"8月2日の価格差を説明する",
			"8月2日時点で、受理時に価格差で支払保留となった請求番号、GR/IR の借方額、税抜請求額、価格差を報告せよ。",
			"請求番号　借方額　税抜額　価格差",
			"該当請求の仕訳を開く。GR/IR の貸方増減が負なら、その絶対値は借方額である。",
			"2026-08-02",
			(_, events) => {
				const row = events.find((r) => r.initial_block === "price-variance");
				return [
					row.doc,
					-BigInt(row.grir_credit_change_JPY),
					row.invoice_net_JPY,
					row.variance_JPY,
				];
			},
		),
		inquire(
			"残る車輪の入庫伝票を渡す",
			"8月3日時点で残った一件の入庫番号、請求待ちの個数、GR/IR の貸方残高を次の担当者に伝えよ。",
			"入庫番号　請求待ちの個数　残高",
			"照会基準日を進め、入庫別の残数量を調べる。",
			"2026-08-03",
			(o, events) => {
				const latest = new Map(events.map((r) => [r.receipt, r]));
				const pending = [...latest.values()].find(
					(r) => BigInt(r.receipt_outstanding) > 0n,
				);
				return [
					pending.receipt,
					pending.receipt_outstanding,
					BigInt(o.pending_invoice) * BigInt(o.order_unit_JPY),
				];
			},
		),
	];
}
