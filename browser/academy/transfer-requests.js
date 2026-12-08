// A manual payment instruction has its own identity. Recording it writes neither ledger.
const transferRegisterKey = "payment-requests/L001-H001/JPY";
function receivingCompany(payer) {
	must(Object.hasOwn(companies, payer), "支払会社を選んでください。");
	return payer === "H001" ? "L001" : "H001";
}
function nextTransferRequest(rows, fields, basis) {
	const ref = canon(fields.ref);
	must(
		/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(ref),
		"指図参照には32文字以内の英数字・ドット・ハイフン・下線を指定してください。",
	);
	must(
		calendarDate(fields.day),
		"振替予定日は YYYY-MM-DD で入力してください。",
	);
	const digits = fields.amount.normalize("NFKC").trim();
	must(
		/^\d{1,19}$/.test(digits) &&
			BigInt(digits) > 0n &&
			BigInt(digits) <= 9223372036854775807n,
		"振替額は正の整数円で入力してください。",
	);
	const amount = BigInt(digits).toString();
	const receiver = receivingCompany(fields.payer);
	const previous = rows.find((row) => row.ref === ref);
	if (previous) {
		must(
			previous.day === fields.day &&
				previous.payer === fields.payer &&
				previous.amount === amount,
			"同じ指図参照で別の内容が登録済みです。依頼番号 " +
				previous.id +
				" を確認してください。",
		);
		return null;
	}
	return {
		id: "PR-" + String(rows.length + 1).padStart(6, "0"),
		ref,
		day: fields.day,
		payer: fields.payer,
		receiver,
		amount,
		basis,
	};
}
function transferRequestForm(root, initial, submit) {
	const form = element("form", ""),
		fields = element("div", "");
	fields.className = "proposal-fields";
	const payer = element("select", "");
	for (const [code, c] of Object.entries(companies))
		payer.add(new Option(code + "　" + c.name, code));
	payer.value = initial.payer;
	const receiver = element("p", "");
	const parties = () => {
		receiver.textContent =
			"受取口座　" + receivingCompany(payer.value) + "-JPY";
	};
	payer.onchange = parties;
	parties();
	const day = element("input", ""),
		amount = element("input", ""),
		ref = element("input", "");
	day.value = initial.day;
	amount.value = initial.amount;
	amount.inputMode = "numeric";
	ref.maxLength = 32;
	for (const [caption, input] of [
		["支払会社", payer],
		["振替予定日", day],
		["振替額（JPY）", amount],
		["指図参照", ref],
	]) {
		input.required = true;
		fields.append(glossaryField(caption, input));
	}
	const button = element("button", "支払依頼を登録");
	button.type = "submit";
	const status = element("p", "");
	status.setAttribute("role", "status");
	form.append(fields, receiver, button, status);
	form.onsubmit = async (e) => {
		e.preventDefault();
		button.disabled = true;
		try {
			await submit({
				day: day.value.trim(),
				payer: payer.value,
				amount: amount.value,
				ref: ref.value,
			});
		} catch (err) {
			status.textContent = err.message || String(err);
		} finally {
			button.disabled = false;
		}
	};
	root.append(form);
	return ref;
}
function transferBasis(parent, basis) {
	if (!basis) return;
	const { plan, contract, revision } = basis;
	const signed = BigInt(plan.signed_jpy);
	parent.append(
		element("h4", "参照した振替案"),
		element(
			"p",
			plan.as_of +
				"　" +
				(contract ? contract + " ／ 変更 " + revision : "仮条件") +
				"　" +
				(signed > 0n ? "L001 → H001" : "H001 → L001") +
				"　" +
				displayYen(signed < 0n ? -signed : signed),
		),
		element(
			"p",
			"試算時の預金　L001 " +
				displayYen(plan.plant.before) +
				" ／ H001 " +
				displayYen(plan.header.before),
		),
	);
}
function transferEvidenceItems(ledger, asOf, row, code) {
	const statements = groupBankStatements(report(ledger, asOf, "bank-files"));
	const results = [];
	const expected = BigInt(row.amount) * (code === row.payer ? -1n : 1n);
	for (const statement of statements) {
		for (const item of statement.items) {
			if (row.ref === "NOTPROVIDED" || !item.transactionIds.includes(row.ref))
				continue;
			results.push({
				reference: item.bank_ref,
				day: item.booking_day,
				amount: displayYen(item.signed_JPY),
				status:
					item.transactionIds.length > 1 || item.reported_batch === "1"
						? "合算の可能性あり。取引別の額を確認"
						: BigInt(item.signed_JPY) === expected
							? "参照・金額・向きが一致"
							: "金額または向きに差異",
			});
		}
	}
	return results;
}
function transferEvidencePanel(root, row, initialDay, read) {
	const form = element("form", ""),
		date = element("input", ""),
		button = element("button", "両口座の明細を照会");
	date.value = initialDay;
	button.type = "submit";
	form.append(glossaryField("明細の取込基準日", date, "key-date"), button);
	const results = element("div", "");
	results.className = "transfer-evidence";
	results.setAttribute("aria-live", "polite");
	root.append(
		element("h4", "指図参照 " + row.ref + " と同じ EndToEndId の銀行明細"),
		form,
		results,
	);
	let revision = 0;
	async function refresh() {
		const token = ++revision,
			day = date.value.trim();
		try {
			must(
				calendarDate(day),
				"明細の取込基準日は YYYY-MM-DD で入力してください。",
			);
			const accounts = await read(day);
			if (!root.isConnected || token !== revision) return;
			results.replaceChildren();
			for (const [code, items] of accounts) {
				results.append(
					element(
						"h5",
						code + (code === row.payer ? " 支払口座" : " 受取口座"),
					),
				);
				if (items.length) {
					for (const item of items) {
						const entry = element("div", "");
						entry.className = "statement-item";
						entry.append(
							element("b", item.reference),
							element("strong", item.amount),
							element("span", "銀行記帳日　" + item.day),
							element("span", item.status),
						);
						results.append(entry);
					}
					if (items.length > 1)
						results.append(
							element(
								"p",
								"同じ指図参照が複数行にあります。銀行通知で対象を特定してください。",
							),
						);
				} else
					results.append(
						element("p", "取込済み明細に同じ EndToEndId はありません。"),
					);
			}
		} catch (e) {
			if (revision === token) results.textContent = e.message || String(e);
		}
	}
	date.oninput = () => {
		revision++;
		results.textContent =
			"基準日を変更しました。両口座の明細を照会してください。";
	};
	form.onsubmit = (e) => {
		e.preventDefault();
		refresh();
	};
	refresh();
	return { date, refresh };
}
function showTransferDesk(target, rows, id, basis) {
	target.refreshTransferRequests = null;
	target.refreshTransferEvidence = null;
	const root = element("section", "");
	root.className = "transfer-requests";
	target.replaceChildren(root);
	if (id) {
		const row = rows.find((r) => r.id === id);
		must(row, id + " に該当する支払依頼はありません。");
		const initialDay =
			practiceState.transferId === id &&
			calendarDate(practiceState.transferAsOf || "")
				? practiceState.transferAsOf
				: [row.day, workDate()].sort().at(-1);
		practiceState.transferId = row.id;
		savePractice();
		const heading = element("h3", "支払依頼 " + row.id);
		heading.tabIndex = -1;
		root.append(
			heading,
			element("p", "指図参照　" + row.ref + " ／ 依頼登録済み"),
			element(
				"p",
				row.day +
					"　" +
					row.payer +
					"-JPY → " +
					row.receiver +
					"-JPY　" +
					displayYen(row.amount),
			),
		);
		transferBasis(root, row.basis);
		root.append(
			element(
				"p",
				"この番号は支払依頼を識別します。出金・入金の確認には各口座の銀行明細を使います。",
			),
		);
		const evidence = transferEvidencePanel(
			root,
			row,
			initialDay,
			async (asOf) => {
				practiceState.transferAsOf = asOf;
				savePractice();
				const codes = [row.payer, row.receiver];
				const books = companyStore
					? await accessCompanyBooks(codes)
					: temporaryEvents;
				return codes.map((code) => {
					const ledger = companyLedger(code, books[code] || []);
					try {
						return [code, transferEvidenceItems(ledger, asOf, row, code)];
					} finally {
						ledger.free();
					}
				});
			},
		);
		target.refreshTransferEvidence = evidence.refresh;
		for (const code of [row.payer, row.receiver])
			addButton(root, code + " の銀行明細を照会", async () => {
				const asOf = evidence.date.value.trim();
				if (!calendarDate(asOf)) {
					evidence.refresh();
					return;
				}
				practiceState.transferAsOf = asOf;
				savePractice();
				const origin = companyCode;
				switchCompany(code);
				const opening = runCompany("F1564 " + asOf);
				const command = companyCommand;
				await opening;
				if (
					command !== companyCommand ||
					practiceMode !== "free" ||
					companyCode !== code
				)
					return;
				const back = addButton(
					$("company-tool"),
					"← 支払依頼 " + row.id + " に戻る",
					() => {
						switchCompany(origin);
						runCompany("F0691 " + row.id);
					},
				);
				$("company-output").before(back);
				back.focus();
			});
		addButton(root, "支払依頼一覧に戻る", () => runCompany("F0691"));
		heading.focus();
		return;
	}
	practiceState.transferId = "";
	savePractice();
	root.append(
		element("h3", "銀行振替の支払依頼"),
		element(
			"p",
			"支払方法は銀行振込、通貨は JPY。登録すると依頼番号を採番します。実際の送金と両社への記帳は行いません。",
		),
	);
	const help = element("p", "");
	help.append(
		termLink("支払依頼", "payment-request"),
		"の番号と銀行明細の参照は、それぞれの記録で確認します。",
	);
	root.append(help);
	transferBasis(root, basis);
	const signed = BigInt(basis?.plan.signed_jpy || "0");
	const refInput = transferRequestForm(
		root,
		{
			payer: basis ? (signed > 0n ? "L001" : "H001") : companyCode,
			day: basis?.plan.as_of || workDate(),
			amount: basis ? String(signed < 0n ? -signed : signed) : "",
		},
		async (fields) => {
			let created;
			const current = await treasuryRegister(transferRegisterKey, (items) => {
				created = nextTransferRequest(items, fields, basis);
				return created;
			});
			if (created) notifyTreasuryChange(transferRegisterKey, current.length);
			if (!root.isConnected) return;
			const saved = created || current.find((r) => r.ref === canon(fields.ref));
			showTransferDesk(target, current, saved.id, null);
			companyMessage(
				created
					? saved.id + " を登録しました。"
					: "同じ指図を受付済みです。既存の依頼を表示します。",
			);
			if (created) playDeskSound("confirmed");
		},
	);
	if (basis) refInput.focus();
	const heading = element("h4", ""),
		list = element("div", "");
	let displayed = 0;
	function appendNew(items) {
		if (items.length < displayed) return;
		for (const row of items.slice(displayed)) {
			const button = addButton(
				list,
				row.id +
					"　" +
					row.ref +
					"　" +
					row.day +
					"　" +
					displayYen(row.amount),
				() => runCompany("F0691 " + row.id),
			);
			list.prepend(button);
		}
		displayed = items.length;
		heading.textContent = "登録済みの依頼　" + displayed + "件";
	}
	const refresh = async () => {
		try {
			appendNew(await treasuryRegister(transferRegisterKey));
		} catch (e) {
			if (root.isConnected) companyMessage(e.message || String(e));
		}
	};
	target.refreshTransferRequests = refresh;
	root.append(heading, list);
	appendNew(rows);
	addButton(root, "依頼一覧を再読込", refresh);
}
