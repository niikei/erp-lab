// F1520 in the lab links an existing statement item to already-posted movements
// on account 1000. The Rust engine checks the selection again when committing.
function openBankWorklist(output, asOf, requested, lessonPost) {
	const code = lessonPost ? "L001" : companyCode;
	output.dataset.asOf = asOf;
	let selected = requested || "",
		filter = "",
		chosen = new Set();
	const list = element("select", "");
	list.id = "bank-work-item";
	const label = element("label", "銀行明細");
	label.htmlFor = list.id;
	const title = element("h3", code + "-JPY　照合日 " + asOf);
	const intro = element(
		"p",
		"銀行明細と、すでに預金勘定に転記された仕訳の対応を記録します。",
	);
	const panel = element("div", "");
	panel.className = "bank-work-detail";
	const feedback = element("p", "");
	feedback.setAttribute("role", "status");
	const seal = element("span", "");
	seal.className = "bank-work-seal";
	seal.hidden = true;
	output.replaceChildren(title, intro, label, list, panel, seal, feedback);
	output.classList.add("bank-work");
	list.onchange = () => {
		selected = list.value;
		if (!lessonPost) {
			practiceState.bankItem = selected;
			savePractice();
		}
		chosen.clear();
		filter = "";
		panel.replaceChildren();
		feedback.textContent = "";
		seal.hidden = true;
		refresh();
	};
	async function post(action, args) {
		if (lessonPost) return lessonPost([action, ...args].join(" "));
		if (companyPosting || code !== companyCode || practiceMode !== "free")
			return;
		list.disabled = true;
		panel.inert = true;
		seal.hidden = true;
		try {
			const posted = await postCompany((events) =>
				[asOf, nextCompanyId(events), action, ...args].join(" "),
			);
			if (!posted || !output.isConnected) return;
			chosen.clear();
			refresh();
			const id = splitEvent(posted.line).id;
			feedback.textContent =
				action === "reconcile"
					? "照合伝票 " + id + " を登録しました。"
					: "照合 " + args[0] + " を取り消しました。取消伝票 " + id;
			receiptEffect(action === "reconcile" ? "matched" : "cancelled", seal);
		} catch (e) {
			if (!output.isConnected) return;
			refresh();
			const reason = e.message || String(e);
			feedback.textContent = reason.includes("precedes latest")
				? "会社の最新伝票日と開いている転記期間を確認してください。照合日 " +
					asOf +
					"　" +
					reason
				: "照合履歴を更新できませんでした。最新の明細と仕訳を確認してください。 " +
					reason;
		} finally {
			list.disabled = false;
			panel.inert = false;
			if (output.isConnected) list.focus();
		}
	}
	function refresh() {
		const openDocs = new Set(
			Array.from(
				panel.querySelectorAll("details[open]"),
				(el) => el.dataset.doc,
			),
		);
		const active = document.activeElement;
		const focusKey = panel.contains(active) ? active.dataset.focusKey : null;
		const selection =
			focusKey === "filter"
				? [active.selectionStart, active.selectionEnd]
				: null;
		const ledger = lessonPost ? db : practiceLedger;
		function originalDocument(doc) {
			const details = element("details", "");
			details.className = "bank-original";
			details.dataset.doc = doc;
			const summary = element("summary", "元伝票 " + doc + " を照会");
			summary.dataset.focusKey = "original:" + doc;
			details.append(summary);
			const read = () => {
				if (
					details.open &&
					details.isConnected &&
					details.childElementCount === 1
				)
					drawJournalEntry(
						details,
						journalEntry(lessonPost ? db : practiceLedger, doc, asOf),
					);
			};
			details.ontoggle = read;
			details.open = openDocs.has(doc);
			return details;
		}
		const movements = report(ledger, asOf, "bank-evidence").rows;
		const bankRows = movements.filter((row) => row[1] === "bank");
		const openCount = bankRows.filter((row) => !row[5]).length;
		list.replaceChildren(
			new Option(
				"明細を選択　未照合 " + openCount + " ／ 全 " + bankRows.length + " 件",
				"",
			),
		);
		for (const [, , id, ref, amount, match] of bankRows)
			list.add(
				new Option(
					[match ? "照合済" : "未照合", ref, displayYen(amount), id].join("　"),
					id,
				),
			);
		const bank = bankRows.find((row) => row[2] === selected);
		list.value = bank?.[2] || "";
		panel.replaceChildren();
		if (!bank) {
			if (selected)
				panel.append(
					element("p", "この基準日に明細 " + selected + " はありません。"),
				);
			else if (!bankRows.length)
				panel.append(element("p", "この基準日までに銀行明細はありません。"));
			return;
		}
		const [day, , id, reference, amount, match] = bank;
		const meta = element("p", "明細ID " + id + "　経理記録日 " + day);
		const registered = groupBankStatements(report(ledger, asOf, "bank-files"))
			.flatMap((statement) => statement.items)
			.find((row) => row.item === id);
		if (registered)
			meta.append(
				"　銀行記帳日 " +
					registered.booking_day +
					"　起算日 " +
					(registered.value_day || "—"),
			);
		const itemHeading = element("h4", "");
		itemHeading.append(
			termLink("銀行参照", "account-servicer-reference"),
			" " + reference + "　" + displayYen(amount),
		);
		panel.append(itemHeading, meta);
		if (registered) panel.append(transactionReferenceLabel(registered));
		if (match) {
			chosen.clear();
			panel.append(element("h4", "照合伝票 " + match));
			for (const [date, side, doc, ref, value, linked] of movements)
				if (side === "book" && linked === match)
					panel.append(
						element(
							"p",
							[doc, date, ref || "参照なし", displayYen(value)].join("　"),
						),
						originalDocument(doc),
					);
			addButton(panel, "この照合を取り消す", () =>
				post("unmatch", [match]),
			).dataset.focusKey = "reset";
		} else {
			const candidates = movements.filter(
				(row) => row[1] === "book" && !row[5],
			);
			chosen = new Set(
				candidates.filter((row) => chosen.has(row[2])).map((row) => row[2]),
			);
			const set = element("fieldset", "");
			set.append(element("legend", "対応する預金仕訳（複数選択可）"));
			const searchLabel = element("label", "伝票ID・参照番号で絞り込み");
			const search = element("input", "");
			search.type = "search";
			search.id = "bank-book-search";
			search.dataset.focusKey = "filter";
			search.value = filter;
			searchLabel.htmlFor = search.id;
			set.append(searchLabel, search);
			const totals = element("p", "");
			totals.setAttribute("aria-live", "polite");
			const rows = [];
			const empty = element("p", "条件に該当する未照合仕訳はありません。");
			for (const [date, , doc, ref, value] of candidates) {
				const group = element("div", "");
				const row = element("label", "");
				row.className = "bank-book-option";
				const checkbox = element("input", "");
				checkbox.type = "checkbox";
				checkbox.checked = chosen.has(doc);
				checkbox.dataset.focusKey = "book:" + doc;
				checkbox.onchange = () => {
					if (checkbox.checked) chosen.add(doc);
					else chosen.delete(doc);
					update();
				};
				const text = element("span", "");
				text.append(
					element("b", doc + "　" + displayYen(value)),
					element("span", date + "　" + (ref ? "参照 " + ref : "参照なし")),
				);
				row.append(checkbox, text);
				group.append(row, originalDocument(doc));
				set.append(group);
				rows.push({ doc, ref, row: group });
			}
			const commit = addButton(panel, "選択した仕訳と照合する", () =>
				post("reconcile", [id, ...chosen]),
			);
			commit.dataset.focusKey = "match";
			panel.insertBefore(set, commit);
			set.append(empty);
			panel.insertBefore(totals, commit);
			function update() {
				const needle = filter.normalize("NFKC").trim().toUpperCase();
				for (const { doc, ref, row } of rows)
					row.hidden =
						!chosen.has(doc) &&
						!(doc + " " + ref).toUpperCase().includes(needle);
				empty.hidden = rows.some((entry) => !entry.row.hidden);
				let sum = 0n;
				for (const [, , doc, , value] of candidates)
					if (chosen.has(doc)) sum += BigInt(value);
				const diff = BigInt(amount) - sum;
				totals.textContent =
					"選択 " +
					chosen.size +
					"件　仕訳合計 " +
					displayYen(sum) +
					"　差額（銀行−選択） " +
					displayYen(diff);
				commit.disabled = !chosen.size || diff !== 0n;
			}
			search.oninput = () => {
				filter = search.value;
				update();
			};
			update();
		}
		if (focusKey) {
			const next = Array.from(panel.querySelectorAll("[data-focus-key]")).find(
				(node) => node.dataset.focusKey === focusKey,
			);
			(next || list).focus({ preventScroll: true });
			if (next && selection) next.setSelectionRange(...selection);
		}
	}
	output.refreshBankItems = refresh;
	refresh();
	list.focus();
}
