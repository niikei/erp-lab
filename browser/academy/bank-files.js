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
		if (openItem)
			addButton(item, "照合処理を開く", () => openItem(row.item)).setAttribute(
				"aria-label",
				row.bank_ref + " の照合処理を開く",
			);
		details.append(item);
	}
	if (!statement.items.length)
		details.append(element("p", "この明細表の入出金は0件です。"));
	target.append(details);
}
function showBankStatements(target, ledger, company, asOf) {
	target.dataset.asOf = asOf;
	const statements = groupBankStatements(report(ledger, asOf, "bank-files"));
	target.replaceChildren(element("h3", company + "-JPY の銀行明細表"));
	if (!statements.length)
		target.append(
			element("p", "この基準日までに取り込んだ明細表はありません。"),
		);
	for (const [i, statement] of statements.reverse().entries())
		drawBankStatement(
			target,
			statement,
			i === 0,
			target.id === "company-output"
				? (id) => runCompany("F1520 " + asOf + " " + id)
				: null,
		);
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
			playDeskSound(posted.existing ? "enter" : "posted");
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
