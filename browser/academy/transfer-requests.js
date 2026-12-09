// A manual payment instruction has its own identity. Recording it writes neither ledger.
const transferRegisterKey = "payment-requests/L001-H001/JPY";
const transferReleaseKey = "payment-request-releases/L001-H001/JPY";
function receivingCompany(payer) {
	must(Object.hasOwn(companies, payer), "支払会社を選んでください。");
	return payer === "H001" ? "L001" : "H001";
}
function nextTransferRequest(rows, fields, basis, createdOn) {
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
		createdOn,
	};
}
// The request is immutable. A release is a dated treasury record and has no
// journal lines. Older requests have no registration day to reconstruct.
function nextTransferRelease(history, row, company, day) {
	must(
		company === row.payer,
		"支払会社 " + row.payer + " の端末でリリースしてください。",
	);
	must(calendarDate(day), "リリース日は YYYY-MM-DD で入力してください。");
	must(
		!row.createdOn || day >= row.createdOn,
		"リリース日は依頼登録日以降を指定してください。",
	);
	const existing = history.find((entry) => entry.request === row.id);
	if (existing) {
		must(
			existing.day === day,
			"この依頼は " + existing.day + " にリリース済みです。",
		);
		return null;
	}
	return { request: row.id, company, day };
}
function transferReleasePanel(root, row, target) {
	const panel = element("section", "");
	panel.className = "transfer-release";
	const state = element("p", ""),
		history = element("ol", "");
	history.className = "request-history";
	const form = element("form", "");
	const day = element("input", "");
	day.value = workDate();
	const submit = element("button", "支払依頼をリリース");
	submit.type = "submit";
	form.append(
		glossaryField("リリース日", day, "payment-request-release"),
		submit,
	);
	const notice = element("p", "");
	notice.setAttribute("role", "status");
	panel.append(
		element("h4", "支払依頼の処理履歴"),
		state,
		history,
		form,
		notice,
	);
	root.append(panel);
	let released,
		paid,
		revision = 0;
	const canRelease = companyCode === row.payer;
	function paint(entries, runs) {
		released = entries.find((entry) => entry.request === row.id);
		paid = paymentForRequest(runs, row, released);
		state.textContent = paid
			? "Cleared　依頼消込済み"
			: released
				? "Released　リリース済み"
				: "Created　依頼登録済み";
		history.replaceChildren();
		function entry(date, action) {
			const line = element("li", "");
			line.append(element("span", date), element("span", action));
			history.append(line);
		}
		entry(row.createdOn || "日付未記録（旧版）", "依頼登録");
		if (released) entry(released.day, released.company + " がリリース");
		if (paid)
			entry(
				paid.day,
				"支払実行 " +
					paid.run +
					" ／ 消込伝票 " +
					paid.journal.header.number +
					" ／ 受付ID " +
					paid.doc,
			);
		asOf.disabled = false;
		form.hidden = !!released || !canRelease;
		showAtDate();
		notice.textContent = paid
			? "支払会社に消込伝票を作成しました。銀行の引落と受取会社の着金は各口座で確認します。"
			: released
				? "支払実行は未記録です。着金の確認には受取口座の銀行明細を使います。"
				: canRelease
					? ""
					: "リリースは支払会社 " + row.payer + " の端末で行います。";
	}
	const asOf = element("input", ""),
		asOfResult = element("p", "");
	asOf.value = workDate();
	asOf.disabled = true;
	asOfResult.setAttribute("role", "status");
	panel.append(
		glossaryField("処理状況の照会基準日", asOf, "key-date"),
		asOfResult,
	);
	function showAtDate() {
		const day = asOf.value.trim();
		let status;
		if (!calendarDate(day)) status = "基準日は YYYY-MM-DD で入力してください。";
		else if (paid && day >= paid.day) status = "Cleared　依頼消込済み";
		else if (released && day >= released.day) status = "Released　リリース済み";
		else if (!row.createdOn)
			status = "旧版の依頼の登録日が不明なため判定できません。";
		else if (day < row.createdOn) status = "登録前";
		else status = "Created　依頼登録済み";
		asOfResult.textContent = calendarDate(day)
			? day + " 時点　" + status
			: status;
	}
	asOf.oninput = showAtDate;
	form.hidden = true;
	const refresh = async () => {
		const token = ++revision;
		try {
			const [entries, runs] = await Promise.all([
				treasuryRegister(transferReleaseKey),
				readTransferRuns(row.id),
			]);
			if (token === revision && root.isConnected) paint(entries, runs);
		} catch (e) {
			if (token === revision && root.isConnected)
				notice.textContent = e.message || String(e);
		}
	};
	target.refreshTransferRequests = refresh;
	form.onsubmit = async (event) => {
		event.preventDefault();
		if (submit.disabled || released) return;
		submit.disabled = true;
		try {
			const date = day.value.trim(),
				payer = companyCode;
			let added;
			const entries = await treasuryRegister(transferReleaseKey, (records) => {
				added = nextTransferRelease(records, row, payer, date);
				return added;
			});
			if (added) notifyTreasuryChange(transferReleaseKey, entries.length);
			if (!root.isConnected) return;
			await refresh();
			if (!root.isConnected) return;
			state.tabIndex = -1;
			state.focus();
			if (added) playDeskSound("confirmed");
		} catch (e) {
			if (root.isConnected) notice.textContent = e.message || String(e);
		} finally {
			submit.disabled = false;
		}
	};
	refresh();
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
			element("p", "指図参照　" + row.ref),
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
		transferReleasePanel(root, row, target);
		addButton(root, "F111 で支払実行・銀行引落を照会", () =>
			runCompany("F111 " + row.id),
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
			const createdOn = workDate();
			let created;
			const current = await treasuryRegister(transferRegisterKey, (items) => {
				created = nextTransferRequest(items, fields, basis, createdOn);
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
	const filter = element("select", "");
	for (const [id, label] of [
		["ALL", "すべて"],
		["Created", "Created　依頼登録済み"],
		["Released", "Released　リリース済み"],
		["Cleared", "Cleared　依頼消込済み"],
	])
		filter.add(new Option(label, id));
	const buttons = new Map();
	let requests = rows,
		released = new Map(),
		paidRuns = new Map(),
		sequence = 0;
	function render() {
		let visible = 0;
		for (const row of requests) {
			let button = buttons.get(row.id);
			if (!button) {
				button = addButton(list, "", () => runCompany("F0691 " + row.id));
				buttons.set(row.id, button);
				list.prepend(button);
			}
			const status = paymentForRequest(paidRuns, row, released.get(row.id))
				? "Cleared"
				: released.has(row.id)
					? "Released"
					: "Created";
			button.textContent = [
				row.id,
				row.ref,
				row.day,
				displayYen(row.amount),
				status,
			].join("　");
			button.hidden = filter.value !== "ALL" && status !== filter.value;
			if (!button.hidden) visible++;
		}
		heading.textContent =
			filter.value === "ALL"
				? "登録済みの依頼　" + requests.length + "件"
				: filter.value + "　" + visible + "件";
	}
	filter.onchange = render;
	const refresh = async () => {
		const token = ++sequence;
		try {
			const [items, releases, runs] = await Promise.all([
				treasuryRegister(transferRegisterKey),
				treasuryRegister(transferReleaseKey),
				readTransferRuns(),
			]);
			if (!root.isConnected || sequence !== token) return;
			requests = items;
			released = new Map(releases.map((entry) => [entry.request, entry]));
			paidRuns = runs;
			render();
		} catch (e) {
			if (root.isConnected) companyMessage(e.message || String(e));
		}
	};
	target.refreshTransferRequests = refresh;
	root.append(
		glossaryField("依頼の処理状況（最新）", filter, "payment-request"),
		heading,
		list,
	);
	addButton(root, "依頼一覧を再読込", refresh);
	refresh();
}
