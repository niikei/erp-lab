function addPeriodInquiry(target, getLedger, scope) {
	const pane = element("div", "");
	pane.hidden = true;
	const button = addButton(target, "F2293 で失敗時の転記期間を照会", () => {
		pane.hidden = !pane.hidden;
		button.setAttribute("aria-expanded", String(!pane.hidden));
		if (pane.hidden) return;
		if (pane.refreshPeriods) pane.refreshPeriods();
		else postingPeriodDesk(pane, getLedger, scope);
		pane.querySelector("input").focus();
	});
	button.setAttribute("aria-expanded", "false");
	target.append(pane);
}

function showPeriodLesson(scope) {
	const pane = element("section", "");
	pane.id = "lesson-period-desk";
	$("screen").replaceChildren(element("h3", "F2293　転記期間の照会"), pane);
	postingPeriodDesk(pane, () => db, scope);
}

// Both dates describe the inquiry. The key date is the end of the training day.
function periodInquiry(ledger, posting, asOf) {
	return JSON.parse(
		ledger.query(
			"/api/posting-period",
			new URLSearchParams({ posting, day: asOf }).toString(),
		),
	);
}
function postingPeriodDesk(root, getLedger, initial, remember) {
	let scope = { ...initial };
	let rendered;
	const form = element("form", "");
	form.className = "partner-filter";
	const posting = element("input", ""),
		asOf = element("input", "");
	for (const field of [posting, asOf]) {
		field.type = "date";
		field.required = true;
	}
	posting.value = scope.posting;
	asOf.value = scope.asOf;
	const search = element("button", "期間を照会");
	form.append(
		glossaryField("調べる転記日", posting, "posting-date"),
		glossaryField("照会の基準日", asOf, "key-date"),
		search,
	);
	const result = element("section", ""),
		label = element("h3", "期間の状態");
	result.setAttribute("aria-label", "期間の照会結果");
	root.replaceChildren(form, result);
	function refresh() {
		const data = periodInquiry(getLedger(), scope.posting, scope.asOf);
		// A posting in another tab need not disturb expanded evidence or keyboard focus.
		const signature = [
			data.company,
			data.asOf,
			data.postingDate,
			data.closedThrough,
		].join("/");
		if (signature === rendered) return;
		rendered = signature;
		const closing = data.coveringClose;
		label.textContent =
			data.company + "　" + data.period + "　" + (closing ? "Closed" : "Open");
		const decision = closing
			? closing.through +
				" の " +
				closing.id +
				" で対象日までの転記を締め切りました。"
			: "対象日を含む月末締めは、この基準日までに記録されていません。";
		result.replaceChildren(
			label,
			element(
				"p",
				"転記日 " +
					data.postingDate +
					" ／ " +
					data.asOf +
					" 終了時点。" +
					decision,
			),
		);
		result.append(
			element(
				"p",
				data.closedThrough
					? "この会社の締め済み最終日　" + data.closedThrough
					: "この会社の月末締め　未実施",
			),
		);
		if (data.postingDate > data.asOf)
			result.append(
				element(
					"p",
					"転記日は照会の基準日より後です。表示は基準日までの締め記録に基づきます。",
				),
			);
		if (data.history.rows.length) {
			const log = element("div", "");
			log.className = "review-history";
			log.append(element("h4", "月末締めの履歴"));
			for (const [through, previous, id] of data.history.rows) {
				const detail = element("details", "");
				detail.append(
					element("summary", through + "　" + id),
					element(
						"p",
						"締め済み最終日　" + (previous || "未実施") + " → " + through,
					),
				);
				detail.ontoggle = () => {
					if (
						!detail.open ||
						!detail.isConnected ||
						detail.querySelector("table")
					)
						return;
					const trace = JSON.parse(
						getLedger().query(
							"/api/trace",
							new URLSearchParams({ id, day: scope.asOf }).toString(),
						),
					);
					drawGrid(
						{
							columns: ["記録日", "締め伝票", "業務操作"],
							rows: trace.header.rows.map(([day, id, kind]) => [day, id, kind]),
						},
						detail,
					);
				};
				log.append(detail);
			}
			result.append(log);
		}
		const help = element("details", "");
		help.append(
			element("summary", "SAP の期間管理と教材の範囲"),
			element(
				"p",
				"SAP の F2293 では転記期間バリアントを選び、通常期間・調整期間・CO 関連期間を管理できます。教材のこの画面では、会社別の月末締めとその証跡を照会します。Open は期間条件を満たすことを表します。仕訳の貸借、証憑参照、業務日の検査は別に行います。",
			),
		);
		help.append(
			termLink("Posting period variant", "posting-period-variant", search),
		);
		result.append(help);
	}
	form.onsubmit = (e) => {
		e.preventDefault();
		if (!calendarDate(posting.value) || !calendarDate(asOf.value)) return;
		scope = { posting: posting.value, asOf: asOf.value };
		remember?.(scope);
		refresh();
		label.tabIndex = -1;
		label.focus();
	};
	refresh();
	root.refreshPeriods = refresh;
	return form;
}
