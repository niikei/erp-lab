// One statement header is repeated on each row of the Rust register. A
// statement without entries still has a header (and an empty item column).
function groupBankStatements(grid) {
	const statements = new Map();
	for (const cells of grid.rows) {
		const row = Object.fromEntries(
			grid.columns.map((key, i) => [key, cells[i]]),
		);
		if (!statements.has(row.statement))
			statements.set(row.statement, { ...row, items: [] });
		if (row.item) {
			row.transactionIds = JSON.parse(row.transaction_refs);
			statements.get(row.statement).items.push(row);
		}
	}
	return [...statements.values()];
}
function displayYen(value) {
	return BigInt(value).toLocaleString("ja-JP") + "円";
}
function transactionReferenceLabel(row) {
	const label = element("span", "");
	label.append(
		termLink("EndToEndId", "end-to-end-identification"),
		"　" +
			(row.transactionIds.map((id) => id || "記載なし").join(" ／ ") ||
				"記録なし"),
	);
	return label;
}
function drawBankStatement(target, statement, expanded, openItem) {
	const details = element("details", "");
	details.className = "statement-record";
	details.dataset.statement = statement.statement_id;
	details.open = expanded;
	details.append(
		element(
			"summary",
			statement.statement_id +
				"　" +
				statement.closing_day +
				"　" +
				displayYen(statement.closing_JPY),
		),
	);
	const totals = element("dl", "");
	totals.className = "bank-totals";
	for (const [label, value] of [
		["取込日", statement.imported],
		["明細表通番", statement.sequence],
		["期首 " + statement.opening_day, displayYen(statement.opening_JPY)],
		["期末 " + statement.closing_day, displayYen(statement.closing_JPY)],
	]) {
		const item = element("div", "");
		const name = element("dt", label);
		if (label === "明細表通番")
			name.replaceChildren(termLink(label, "electronic-sequence-number"));
		item.append(name, element("dd", value));
		totals.append(item);
	}
	details.append(totals);
	for (const row of statement.items) {
		const item = element("div", "");
		item.className = "statement-item";
		item.append(
			element("b", row.bank_ref),
			element("strong", displayYen(row.signed_JPY)),
			element(
				"span",
				"銀行記帳日 " + row.booking_day + "　起算日 " + (row.value_day || "—"),
			),
			element("span", "明細ID " + row.item),
		);
		item.append(transactionReferenceLabel(row));
		if (openItem) {
			const open = addButton(item, "照合処理を開く", () => openItem(row.item));
			open.setAttribute("aria-label", row.bank_ref + " の照合処理を開く");
			open.dataset.item = row.item;
		}
		details.append(item);
	}
	if (!statement.items.length)
		details.append(element("p", "この明細表の入出金は0件です。"));
	target.append(details);
}
function showBankStatements(target, ledger, company, asOf, selected = "") {
	target.dataset.asOf = asOf;
	const statements = groupBankStatements(report(ledger, asOf, "bank-files"));
	target.replaceChildren(element("h3", company + "-JPY の銀行明細表"));
	if (!statements.length)
		target.append(
			element("p", "この基準日までに取り込んだ明細表はありません。"),
		);
	if (selected && !statements.some((s) => s.statement === selected))
		target.append(
			element("p", "指定した明細は、この照会日までの取込記録にありません。"),
		);
	for (const [i, statement] of statements.reverse().entries()) {
		drawBankStatement(
			target,
			statement,
			selected ? statement.statement === selected : i === 0,
			target.id === "company-output"
				? (id) => runCompany("F1520 " + asOf + " " + id)
				: null,
		);
		if (target.id === "company-output") {
			const details = target.lastElementChild;
			addButton(details, "この期末日の三つの残高を見る", () =>
				runCompany("F5175 " + asOf + " " + statement.closing_day),
			);
			if (selected === statement.statement)
				details.querySelector("summary").focus();
		}
	}
	addButton(target, "銀行照合表を開く", () =>
		target.id === "screen"
			? renderBankEvidence(target, ledger, company, asOf)
			: runCompany("BANK " + asOf),
	);
}
function bankImportError(error, code) {
	const text = error.message || String(error);
	const hints = [
		[
			"wrong bank account or currency",
			"選択中の会社の口座は " + code + "-JPY、通貨は JPY です。",
		],
		[
			"statement closing balance",
			"期首残高と入出金の合計が期末残高と一致するか、符号を含めて確認してください。",
		],
		[
			"previous statement",
			"直前の明細表の通番と期末残高を F1564 で確認してください。",
		],
		[
			"statement dates do not fit",
			"取込日は銀行明細の期末日以降を指定してください。",
		],
		[
			"already has different content",
			"同じ明細表番号で内容が異なります。金額・日付・取引参照を登録済みの明細表と照合してください。",
		],
	];
	const hint = hints.find(([message]) => text.includes(message));
	return hint ? hint[1] + "　" + text : text;
}
function bankImportForm(tool) {
	const code = companyCode,
		form = element("form", ""),
		fields = element("fieldset", "");
	form.className = "statement-import";
	fields.append(element("legend", code + "-JPY　camt.053.001.08"));
	const date = element("input", "");
	date.id = "bank-import-day";
	date.value = $("company-day").value;
	const dateLabel = element("label", "取込日（YYYY-MM-DD）");
	dateLabel.htmlFor = date.id;
	const file = element("input", "");
	file.type = "file";
	file.id = "bank-import-file";
	file.accept = ".xml,application/xml,text/xml";
	const fileLabel = element("label", "架空の銀行明細 XML");
	fileLabel.htmlFor = file.id;
	const source = element("p", "ファイルまたは教材例を選択してください。");
	const preview = element("button", "内容を検査　↵");
	preview.type = "submit";
	const output = element("div", "");
	output.id = "company-output";
	output.setAttribute("aria-live", "polite");
	let sample,
		revision = 0,
		checked;
	function invalidate() {
		revision++;
		checked = null;
		output.replaceChildren();
		commit.disabled = true;
		companyMessage("");
	}
	function chooseSample(xml, name, imported) {
		file.value = "";
		sample = xml;
		date.value = imported;
		source.textContent = "教材例　" + name;
		invalidate();
		preview.focus();
	}
	const example = addButton(fields, "10月31日の資金集中明細を使う", () =>
		chooseSample(
			book.sweep_statements[code],
			"sweep-" + code + ".xml",
			"2026-11-01",
		),
	);
	addButton(fields, "11月の同額振替二件を使う", () =>
		chooseSample(
			book.transfer_statements[code],
			"transfer-" + code + ".xml",
			code === "H001" ? "2026-11-01" : "2026-11-02",
		),
	);
	file.onchange = () => {
		sample = false;
		source.textContent = file.files[0]?.name || "ファイルを選択してください。";
		invalidate();
	};
	date.oninput = invalidate;
	fields.prepend(dateLabel, date, fileLabel, file);
	fields.append(source, preview);
	const commit = addButton(fields, "検査した明細を登録", async () => {
		if (
			!checked ||
			companyPosting ||
			practiceMode !== "free" ||
			code !== companyCode
		)
			return;
		const { xml, day } = checked;
		fields.disabled = true;
		try {
			const posted = await postCompany(
				(events, ledger) =>
					JSON.parse(
						ledger.change(
							"/api/bank-file",
							JSON.stringify({ day, xml, commit: false }),
						),
					).event,
			);
			if (!posted || !form.isConnected) return;
			commit.disabled = true;
			checked = null;
			companyMessage(
				posted.existing
					? "同じ銀行明細は登録済みです。"
					: "銀行明細を登録しました。",
			);
			if (!posted.existing) receiptEffect("recorded", $("company-receipt"));
			addButton(output, "登録した明細表を開く", () =>
				runCompany("F1564 " + day),
			).focus();
		} catch (e) {
			companyMessage(bankImportError(e, code));
		} finally {
			fields.disabled = false;
		}
	});
	commit.disabled = true;
	form.onsubmit = async (event) => {
		event.preventDefault();
		const attempt = ++revision;
		checked = null;
		commit.disabled = true;
		output.replaceChildren();
		try {
			const day = date.value.trim(),
				chosen = file.files[0];
			must(calendarDate(day), "取込日を YYYY-MM-DD で入力してください。");
			must(sample || chosen, "XML ファイルまたは教材例を選択してください。");
			must(
				!chosen || chosen.size <= 2 * 1024 * 1024,
				"教材で読み込める XML は2 MiBまでです。",
			);
			const xml = sample || (await chosen.text());
			if (companyStore) await accessCompanyBooks([code]);
			if (
				attempt !== revision ||
				!form.isConnected ||
				practiceMode !== "free" ||
				code !== companyCode
			)
				return;
			syncCompany();
			const result = JSON.parse(
				practiceLedger.change(
					"/api/bank-file",
					JSON.stringify({ day, xml, commit: false }),
				),
			);
			const [statement] = groupBankStatements(result.entries);
			drawBankStatement(output, statement, true);
			output.append(
				element(
					"p",
					result.reported_available === null
						? "銀行通知に日末利用可能残高（CLAV）の記載はありません。"
						: "銀行が通知した日末利用可能残高（CLAV）　" +
								displayYen(result.reported_available),
				),
			);
			if (result.status === "already imported") {
				companyMessage(
					"同じ銀行明細は登録済みです。取込日 " + statement.imported,
				);
				addButton(output, "登録した明細表を開く", () =>
					runCompany("F1564 " + day),
				).focus();
			} else {
				companyMessage("検査完了　" + statement.items.length + "件　登録前");
				checked = { xml, day };
				commit.disabled = false;
				commit.focus();
			}
		} catch (e) {
			if (attempt === revision && form.isConnected && practiceMode === "free")
				companyMessage(bankImportError(e, code));
		}
	};
	form.append(fields);
	tool.append(form, output);
	example.focus();
}

function showBankMonitor(target, ledger, company, asOf, selectedDay, remember) {
	let days = reportRows(ledger, asOf, "bank-monitor");
	let statements = groupBankStatements(report(ledger, asOf, "bank-files"));
	let movements = report(ledger, asOf, "bank-evidence").rows;
	const list = element("select", "");
	list.id = "bank-monitor-day";
	list.dataset.term = "closing-booked-balance";
	function fillDays() {
		list.replaceChildren();
		for (const day of days) {
			const diff = BigInt(day.closing_JPY || 0) - BigInt(day.ledger_JPY);
			const status = !day.last_statement
				? "明細表なし"
				: diff
					? "差額 " + displayYen(diff)
					: "残高一致";
			list.add(new Option(day.closing_day + "　" + status, day.closing_day));
		}
	}
	fillDays();
	if (selectedDay) {
		must(
			days.some((d) => d.closing_day === selectedDay),
			"期末日は照会基準日までの14日間から選んでください。",
		);
		list.value = selectedDay;
	}
	const label = element("label", "期末日を選択");
	label.htmlFor = list.id;
	const panel = element("section", "");
	panel.setAttribute("aria-label", "日末残高の検算");
	target.dataset.asOf = asOf;
	const view = element("section", "");
	view.className = "bank-monitor";
	target.replaceChildren(view);
	view.append(
		element("h3", company + "-JPY　日末の銀行明細"),
		element("p", "照会基準日 " + asOf + " までに受け付けた明細表"),
		label,
		list,
		panel,
	);
	function inspect() {
		const day = days.find((d) => d.closing_day === list.value);
		panel.replaceChildren(element("h4", day.closing_day + " の日末"));
		const balance = BigInt(day.ledger_JPY);
		if (!day.last_statement) {
			panel.append(
				element(
					"p",
					"この日を期末とする明細表は受け付けていません。銀行残高は未確認です。",
				),
				element("p", "同日帳簿残高　" + displayYen(balance)),
			);
			return;
		}
		const figures = element("dl", "");
		figures.className = "bank-totals";
		for (const [name, value] of [
			["銀行期末残高", displayYen(day.closing_JPY)],
			["同日帳簿残高", displayYen(balance)],
			["期末差額（銀行−帳簿）", displayYen(BigInt(day.closing_JPY) - balance)],
			[
				"未照合明細",
				BigInt(day.item_count) -
					BigInt(day.matched_count) +
					" ／ " +
					day.item_count +
					" 件",
			],
		]) {
			const pair = element("div", "");
			pair.append(element("dt", name), element("dd", value));
			figures.append(pair);
		}
		const received = element(
			"p",
			"最終明細表 " + day.last_statement + "　取込日 ",
		);
		const when = element("time", day.received_on);
		when.dateTime = day.received_on;
		received.append(when);
		panel.append(figures, received);
		async function openItem(id) {
			const opening = runCompany("F1520 " + asOf + " " + id);
			const request = companyCommand;
			await opening;
			if (
				request !== companyCommand ||
				companyCode !== company ||
				practiceMode !== "free"
			)
				return;
			const back = addButton(
				$("company-tool"),
				"← " + day.closing_day + " の日末残高に戻る",
				async () => {
					await runCompany("F6388 " + asOf + " " + day.closing_day);
					const button = Array.from(
						$("company-output")?.querySelectorAll("button[data-item]") || [],
					).find((b) => b.dataset.item === id);
					if (button) {
						button.closest("details").open = true;
						button.focus();
					}
				},
			);
			$("company-output").before(back);
		}
		for (const statement of statements.filter(
			(s) => s.closing_day === day.closing_day,
		))
			drawBankStatement(
				panel,
				statement,
				false,
				target.id === "company-output" ? openItem : null,
			);
		const later = movements.filter(
			([date, side]) => side === "book" && date > day.closing_day,
		);
		const net = later.reduce((sum, row) => sum + BigInt(row[4]), 0n);
		const review = element("details", "");
		review.className = "monitor-postings";
		review.append(
			element("summary", "期末後の預金仕訳　" + later.length + "件"),
			element(
				"p",
				"期末後の増減 " +
					displayYen(net) +
					"　照会基準日の帳簿残高 " +
					displayYen(balance + net),
			),
		);
		for (const [date, , doc, ref, amount] of later) {
			const details = element("details", "");
			details.append(
				element(
					"summary",
					date +
						"　" +
						doc +
						"　" +
						displayYen(amount) +
						(ref ? "　" + ref : ""),
				),
			);
			details.ontoggle = () => {
				if (
					details.open &&
					details.isConnected &&
					details.childElementCount === 1
				)
					drawJournalEntry(details, journalEntry(ledger, doc, asOf));
			};
			details.dataset.doc = doc;
			review.append(details);
		}
		panel.append(review);
	}
	list.onchange = () => {
		remember?.(list.value);
		inspect();
	};
	target.refreshMonitor = (currentLedger) => {
		if (!view.isConnected) return;
		const currentDay = list.value;
		const key = (el) => el.dataset.doc || el.dataset.statement || "";
		const opened = new Set(
			Array.from(
				panel.querySelectorAll("details[open]"),
				(el) => el.className + ":" + key(el),
			),
		);
		const focused = document.activeElement;
		const focusItem = panel.contains(focused) && focused.dataset.item;
		const summary =
			focused.tagName === "SUMMARY" && panel.contains(focused)
				? focused.parentElement
				: null;
		const focusKey = summary && summary.className + ":" + key(summary);
		ledger = currentLedger;
		days = reportRows(ledger, asOf, "bank-monitor");
		statements = groupBankStatements(report(ledger, asOf, "bank-files"));
		movements = report(ledger, asOf, "bank-evidence").rows;
		fillDays();
		list.value = currentDay;
		inspect();
		for (const item of panel.querySelectorAll("details")) {
			const id = item.className + ":" + key(item);
			if (opened.has(id)) item.open = true;
			if (id === focusKey)
				item.querySelector("summary").focus({ preventScroll: true });
		}
		if (focusItem)
			Array.from(panel.querySelectorAll("button[data-item]"))
				.find((b) => b.dataset.item === focusItem)
				?.focus({ preventScroll: true });
	};
	inspect();
}
