// Dated assignments and their revisions belong to the pool, outside either company's journal.
const poolRegisterKey = "pool-contract/L001-H001/JPY";
const tabTreasuryRegisters = new Map();
function poolAssignments(history) {
	return Array.from(
		new Map(history.map((row) => [row.ref, row])).values(),
	).sort((a, b) => a.from.localeCompare(b.from));
}
function effectivePoolAgreement(history, day) {
	return (
		poolAssignments(history).find(
			(row) => row.from <= day && (!row.to || day <= row.to),
		) || null
	);
}
function nextPoolRevision(history, form, expected) {
	const rows = poolAssignments(history);
	const old = rows.find((r) => r.ref === form.ref);
	must(
		/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(form.ref),
		"契約参照は英数字で始まる32文字以内の英数字・ドット・ハイフン・下線を使ってください。",
	);
	must(
		(old?.rev || 0) === expected,
		"契約参照は登録済みか、別の画面で変更されました。一覧から対象を開き直してください。",
	);
	must(
		calendarDate(form.from) &&
			(!form.to || (calendarDate(form.to) && form.from <= form.to)),
		"有効期間を YYYY-MM-DD で指定し、終了日を開始日以降にしてください。",
	);
	for (const key of ["target", "minimum", "maximum"]) {
		must(
			/^\d{1,19}$/.test(form[key]) && BigInt(form[key]) <= 9223372036854775807n,
			"目標・下限・上限は範囲内の0以上の整数円を指定してください。",
		);
		form[key] = BigInt(form[key]).toString();
	}
	must(
		["both", "up", "down"].includes(form.direction),
		"振替方向を選んでください。",
	);
	must(
		form.maximum === "0" || BigInt(form.minimum) <= BigInt(form.maximum),
		"一回の上限は下限以上にしてください。",
	);
	const overlap = rows.find(
		(r) =>
			r.ref !== form.ref &&
			(!r.to || form.from <= r.to) &&
			(!form.to || r.from <= form.to),
	);
	must(
		!overlap,
		"有効期間が " + overlap?.ref + " と重なります。終了日当日も有効です。",
	);
	must(
		!old || Object.keys(form).some((k) => form[k] !== old[k]),
		"登録条件は同じです。",
	);
	return {
		...form,
		rev: history.length + 1,
		changedAt: new Date().toISOString(),
	};
}
function poolHistory(change) {
	return treasuryRegister(poolRegisterKey, change);
}
// The optional callback runs inside the same transaction as its write. A null
// result acknowledges an identical, already recorded request without appending.
async function treasuryRegister(key, change) {
	if (!companyStore) {
		const rows = tabTreasuryRegisters.get(key) || [];
		const row = change?.(rows);
		if (row) tabTreasuryRegisters.set(key, [...rows, row]);
		return tabTreasuryRegisters.get(key) || rows;
	}
	return new Promise((resolve, reject) => {
		const tx = companyStore.transaction(
			"companies",
			change ? "readwrite" : "readonly",
		);
		const store = tx.objectStore("companies");
		const req = store.get(key);
		let rows, issue;
		req.onsuccess = () => {
			rows = req.result || [];
			if (change)
				try {
					const row = change(rows);
					if (row) {
						rows = [...rows, row];
						store.put(rows, key);
					}
				} catch (e) {
					issue = e;
					tx.abort();
				}
		};
		tx.oncomplete = () => resolve(rows);
		tx.onabort = () =>
			reject(
				issue || tx.error || Error("資金台帳を読み書きできませんでした。"),
			);
	});
}
function notifyTreasuryChange(key, version) {
	if (!companyStore) return;
	if (companyChannel) companyChannel.postMessage(key);
	else
		try {
			localStorage.setItem(key, String(version));
		} catch {}
}
function poolDirection(value) {
	return { both: "双方向", up: "子から親のみ", down: "親から子のみ" }[value];
}
function showPoolRegister(target, day, history, save) {
	const root = element("section", "");
	root.className = "pool-register";
	const active = effectivePoolAgreement(history, day);
	root.append(
		element("h3", "資金プール契約台帳"),
		element("p", "子口座 L001-JPY ／ 親口座 H001-JPY"),
		element(
			"p",
			day +
				" の適用条件　" +
				(active ? active.ref + " ／ 変更 " + active.rev : "該当なし"),
		),
	);
	const period = element("p", "");
	period.append(
		termLink("有効期間", "validity-period"),
		"は開始日と終了日を含みます。",
	);
	root.append(period);
	const rows = poolAssignments(history),
		list = element("div", "");
	root.append(list);
	const editor = element("div", ""),
		audit = element("details", "");
	root.append(editor, audit);
	audit.append(element("summary", "変更履歴　" + history.length + "件"));
	const labels = {
		from: "有効開始日",
		to: "有効終了日",
		direction: "方向",
		target: "目標",
		minimum: "下限",
		maximum: "上限",
	};
	for (const row of [...history].reverse()) {
		const old = history.findLast((r) => r.ref === row.ref && r.rev < row.rev);
		audit.append(
			element(
				"h4",
				"変更 " + row.rev + "　" + row.ref + (old ? "　改定" : "　新規"),
			),
		);
		audit.append(
			element(
				"small",
				row.changedAt.slice(0, 19).replace("T", " ") + " UTC ／ 教材の資金担当",
			),
		);
		for (const [key, label] of Object.entries(labels)) {
			if (old && row[key] === old[key]) continue;
			const fmt = (value) =>
				key === "direction" ? poolDirection(value) : value || "期限なし";
			audit.append(
				element(
					"p",
					label + "　" + (old ? fmt(old[key]) + " → " : "") + fmt(row[key]),
				),
			);
		}
	}
	const alert = element("p", "");
	alert.setAttribute("role", "status");
	root.prepend(alert);
	target.replaceChildren(root);
	target.notifyContractChange = () => {
		alert.textContent =
			"別タブで台帳が更新されました。編集中の内容を控え、台帳を再読込してください。";
	};
	function edit(row, focus = true) {
		const form = element("form", ""),
			fields = element("div", "");
		fields.className = "proposal-fields";
		const field = (text, value, key) => {
			const input = element("input", "");
			input.value = value;
			fields.append(glossaryField(text, input, key));
			return input;
		};
		const ref = field("契約参照", row?.ref || "");
		ref.readOnly = Boolean(row);
		ref.maxLength = 32;
		const from = field("有効開始日", row?.from || day, "validity-period"),
			to = field(
				"有効終了日（空欄で期限なし）",
				row?.to || "",
				"validity-period",
			);
		const terms = poolTermFields(row || defaultPoolTerms);
		const submitButton = element("button", row ? "変更を記録" : "契約を登録");
		submitButton.type = "submit";
		form.append(
			element("h4", row ? "契約を改定　" + row.ref : "新しい契約条件"),
			fields,
			terms.fields,
			submitButton,
		);
		const notice = element("p", "");
		notice.setAttribute("role", "status");
		form.append(notice);
		form.onsubmit = async (e) => {
			e.preventDefault();
			submitButton.disabled = true;
			try {
				const data = {
					ref: canon(ref.value),
					from: from.value.trim(),
					to: to.value.trim(),
					...terms.values(),
				};
				const after = await save(data, row?.rev || 0);
				if (after && root.isConnected) {
					showPoolRegister(target, day, after, save);
					const status = target.querySelector('[role="status"]');
					status.textContent = data.ref + " の契約条件を記録しました。";
					Array.from(target.querySelectorAll("[data-contract-ref]"))
						.find((button) => button.dataset.contractRef === data.ref)
						?.focus();
				}
			} catch (err) {
				notice.textContent = err.message || String(err);
			} finally {
				submitButton.disabled = false;
			}
		};
		editor.replaceChildren(form);
		if (focus) (row ? from : ref).focus();
	}
	for (const row of rows) {
		const box = element("article", "");
		box.append(
			element(
				"h4",
				row.ref +
					"　" +
					(row.rev === active?.rev
						? "適用中"
						: row.from > day
							? "開始前"
							: "期間終了"),
			),
			element(
				"p",
				row.from +
					" ～ " +
					(row.to || "期限なし") +
					"　" +
					poolDirection(row.direction),
			),
			element(
				"p",
				"目標 " +
					displayYen(row.target) +
					" ／ 下限 " +
					displayYen(row.minimum) +
					" ／ 上限 " +
					(row.maximum === "0" ? "なし" : displayYen(row.maximum)),
			),
		);
		const change = addButton(box, row.ref + " を改定", () => edit(row));
		change.className = "pool-edit";
		change.dataset.contractRef = row.ref;
		list.append(box);
	}
	addButton(list, "新しい契約条件を入力", () => edit(null)).className =
		"pool-edit";
	if (target.id === "company-output") {
		addButton(list, "同じ基準日の振替案を開く", () =>
			runCompany("F3265 " + day),
		);
		addButton(list, "台帳を再読込", () => runCompany("F3266A " + day));
	}
	edit(null, false);
}
async function openCompanyPoolTool(code, day, target) {
	const read = await poolHistory();
	if (
		!target.isConnected ||
		target.dataset.asOf !== day ||
		practiceState.transaction !== code
	)
		return;
	const agreement = effectivePoolAgreement(read, day);
	if (code === "F3266A") {
		showPoolRegister(target, day, read, async (data, expected) => {
			const rows = await poolHistory((history) =>
				nextPoolRevision(history, data, expected),
			);
			notifyTreasuryChange(poolRegisterKey, rows.length);
			playDeskSound("confirmed");
			return rows;
		});
		return;
	}
	showCashProposal(
		target,
		day,
		async (asOf, terms) => {
			const proposal = await companyCashProposal(asOf, terms);
			const current = effectivePoolAgreement(await poolHistory(), asOf);
			must(
				current?.rev === agreement?.rev,
				"有効な契約条件が変わりました。基準日を指定して F3265 を開き直してください。",
			);
			return proposal;
		},
		agreement,
	);
	target.notifyContractChange = () =>
		target.invalidateProposal?.(
			"契約台帳が更新されました。基準日を指定して F3265 を開き直してください。",
		);
}
