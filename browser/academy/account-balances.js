const balanceCodes = ["FAGLB03", "F0707A"];

function balanceSelection(args, defaultDay) {
	const [account = "*", asOf = defaultDay, ledger = "0L"] = args;
	must(
		args.length <= 3 &&
			(account === "*" || /^\d{4}$/.test(account)) &&
			calendarDate(asOf) &&
			["0L", "MG"].includes(ledger.toUpperCase()),
		"勘定番号（全件は *）、基準日 YYYY-MM-DD、元帳 0L または MG の順です。",
	);
	return { account, asOf, ledger: ledger.toUpperCase() };
}
function balanceRows(db, route, fields) {
	const grid = JSON.parse(
		db.query(route, new URLSearchParams(fields).toString()),
	);
	return grid.rows.map((row) =>
		Object.fromEntries(grid.columns.map((column, i) => [column, row[i]])),
	);
}
const periodAmounts = [
	["期首", "opening_signed_JPY"],
	["借方取引高", "debit_turnover"],
	["貸方取引高", "credit_turnover"],
	["期末", "closing_signed_JPY"],
];
function accountBalanceDesk(target, getLedger, company, scope, onSearch) {
	const { account, asOf, ledger } = scope;
	const fiscal = () =>
		balanceRows(getLedger(), "/api/report", {
			name: "fiscal",
			day: asOf,
			ledger,
		});
	const chart = fiscal();
	const name = chart.find((row) => row.code === account)?.account;
	const form = element("form", "");
	form.className = "partner-filter";
	const accounts = element("select", "");
	accounts.add(new Option("すべての勘定", "*"));
	for (const row of chart.filter((r) => /^\d{4}$/.test(r.code)))
		accounts.add(new Option(row.code + "　" + row.account, row.code));
	if (!Array.from(accounts.options).some((o) => o.value === account))
		accounts.add(new Option(account + "　未登録", account));
	accounts.value = account;
	const date = element("input", "");
	date.type = "date";
	date.required = true;
	date.value = asOf;
	const books = element("select", "");
	books.add(new Option("0L　基礎元帳", "0L"));
	books.add(new Option("MG　管理調整を含む", "MG"));
	books.value = ledger;
	const submit = element("button", "照会");
	submit.type = "submit";
	form.append(
		glossaryField("G/L 勘定", accounts, "general-ledger-account"),
		glossaryField("基準日", date, "key-date"),
		glossaryField("元帳", books, "ledger"),
		submit,
	);
	form.onsubmit = (e) => {
		e.preventDefault();
		onSearch([accounts.value, date.value, books.value]);
	};
	const result = element("section", "");
	result.className = "balance-results";
	target.replaceChildren(form, result);

	function refresh() {
		const openKeys = new Set(
			Array.from(
				result.querySelectorAll("details[open]"),
				(d) => d.dataset.trace,
			),
		);
		const focused = document.activeElement?.closest("summary")?.parentElement;
		const restore =
			focused && result.contains(focused) ? focused.dataset.trace : null;
		const initial = !result.childElementCount;
		result.replaceChildren();
		result.append(
			element(
				"h3",
				[
					company,
					ledger,
					asOf + " 現在",
					account === "*" ? "全勘定" : account + "　" + (name || "未登録"),
				].join("　"),
			),
		);
		if (account === "*") {
			const wrap = element("div", "");
			wrap.className = "grid-scroll";
			const table = element("table", "");
			const header = table.createTHead().insertRow();
			for (const text of [
				"勘定",
				"勘定名",
				"年度期首",
				"借方取引高",
				"貸方取引高",
				"基準日残高",
			])
				header.append(element("th", text));
			const body = table.createTBody();
			for (const row of initial ? chart : fiscal()) {
				const tr = body.insertRow();
				const cell = tr.insertCell();
				if (/^\d{4}$/.test(row.code))
					addButton(cell, row.code, () => onSearch([row.code, asOf, ledger]));
				else cell.textContent = row.code;
				tr.insertCell().textContent = row.account;
				for (const [, key] of periodAmounts)
					tr.insertCell().textContent = displayYen(row[key]);
			}
			wrap.append(table);
			result.append(wrap);
			return;
		}
		if (!name) {
			result.append(
				element("p", "この会社の勘定科目表に該当する番号はありません。"),
			);
			return;
		}
		const fields = { day: asOf, code: account, ledger };
		for (const row of balanceRows(
			getLedger(),
			"/api/account-periods",
			fields,
		)) {
			const panel = element("details", "");
			panel.className = "balance-period";
			panel.dataset.period = row.period;
			panel.dataset.trace = row.period;
			const summary = element("summary", "");
			summary.append(element("strong", row.period));
			const amounts = element("span", "");
			amounts.className = "balance-amounts";
			for (const [label, key] of periodAmounts) {
				const amount = element("span", "");
				amount.append(
					element(
						"small",
						key === "closing_signed_JPY" && row.period === asOf.slice(0, 7)
							? "基準日残高"
							: label,
					),
					element("b", displayYen(row[key])),
				);
				amounts.append(amount);
			}
			summary.append(amounts);
			panel.append(summary);
			function lines() {
				if (!panel.open || !panel.isConnected || panel.childElementCount > 1)
					return;
				const entries = balanceRows(getLedger(), "/api/account", {
					...fields,
					period: row.period,
				});
				if (!entries.length)
					panel.append(element("p", "この期間の転記は0件です。"));
				for (const entry of entries) {
					const key = JSON.stringify([row.period, entry.doc, entry.ordinal]);
					const label = [
						entry.day,
						"行 " + entry.ordinal,
						"借方 " + displayYen(entry.debit_JPY),
						"貸方 " + displayYen(entry.journal_credit_JPY),
						entry.storage_ledger,
					].join("　");
					panel.append(
						documentTraceDetails(
							getLedger,
							asOf,
							label,
							entry.doc,
							key,
							openKeys.has(key),
						),
					);
				}
			}
			panel.ontoggle = lines;
			panel.open =
				openKeys.has(row.period) ||
				(initial && row.period === asOf.slice(0, 7));
			result.append(panel);
			lines();
		}
		if (restore)
			Array.from(result.querySelectorAll("details"))
				.find((d) => d.dataset.trace === restore)
				?.querySelector("summary")
				?.focus({ preventScroll: true });
	}
	target.refreshBalances = refresh;
	refresh();
}

function showBalanceLesson(code, args) {
	const scope = balanceSelection(args, "2027-01-31");
	const panel = element("section", "");
	panel.id = "balance-investigation";
	panel.dataset.scope = JSON.stringify(scope);
	$("screen").replaceChildren(element("h3", code + "　期間別残高"), panel);
	accountBalanceDesk(
		panel,
		() => db,
		"L001",
		scope,
		(options) => submit([code, ...options].join(" ")),
	);
}

function balanceLessonSteps() {
	function inquiry(title, brief, prompt, hint, account, asOf, identify) {
		return {
			...step(title, brief, prompt, hint, (raw, env) => {
				const wanted = { account, asOf, ledger: "0L" };
				must(
					$("balance-investigation")?.dataset.scope === JSON.stringify(wanted),
					"先に指定された勘定・基準日・元帳で残高を照会してください。",
				);
				const fields = { day: asOf, code: account, ledger: "0L" };
				const months = balanceRows(env.db, "/api/account-periods", fields);
				const lines = balanceRows(env.db, "/api/account", {
					...fields,
					period: asOf.slice(0, 7),
				});
				const answer = identify(months.at(-1), lines, env.db).join(" ");
				must(
					canon(raw) === canon(answer),
					"借方・貸方の列と符号を確認し、当該期間の元伝票を調べてください。",
				);
				return { message: asOf + "　" + account + "　" + answer };
			}),
			balanceDesk: true,
		};
	}
	return [
		inquiry(
			"12月の預金を検算する",
			"元帳 0L、工場 L001 の預金勘定 1000 を12月31日時点で照会する。12月の借方取引高、貸方取引高、期末残高を答えよ。",
			"借方取引高　貸方取引高　期末残高",
			"FAGLB03 1000 2026-12-31 0L と入力する。預金を借方正で読む。",
			"1000",
			"2026-12-31",
			(r) => [r.debit_turnover, r.credit_turnover, r.closing_signed_JPY],
		),
		inquiry(
			"新年度の初日を再現する",
			"1月1日現在の預金勘定 1000 について、1月の期首残高と、当日までにこの勘定へ転記された明細の件数を引き継げ。",
			"期首残高　明細件数",
			"F0707A でも残高を照会できる。前年度からの繰越と、1月に受け付けた仕訳を区別する。",
			"1000",
			"2027-01-01",
			(r, lines) => [r.opening_signed_JPY, lines.length],
		),
		inquiry(
			"費用の借方取引高が負になる理由",
			"1月2日現在、費用勘定 5100 の借方取引高が負になった。借方を減らした取消伝票番号、その元伝票番号、基準日残高を答えよ。",
			"取消伝票　元伝票　基準日残高",
			"5100 の1月の明細を開き、借方が負の伝票の「参照元伝票」を調べる。費用の年度期首は零である。",
			"5100",
			"2027-01-02",
			(r, lines, ledger) => {
				const neg = lines.find((l) => BigInt(l.debit_JPY) < 0n);
				const trace = JSON.parse(
					ledger.query(
						"/api/trace",
						new URLSearchParams({ id: neg.doc, day: "2027-01-02" }).toString(),
					),
				);
				return [neg.doc, trace.sources.rows[0][1], r.closing_signed_JPY];
			},
		),
		inquiry(
			"同じ二件の預金側を照合する",
			"1月2日の預金勘定 1000 を開く。二件の取消を含む1月の借方取引高、貸方取引高、基準日残高はいくらか。負の符号も記入せよ。",
			"借方取引高　貸方取引高　基準日残高",
			"預金は前期末から残高を引き継ぐ。通常の取消とマイナス転記について、どちらの取引高が動いたかを確認する。",
			"1000",
			"2027-01-02",
			(r) => [r.debit_turnover, r.credit_turnover, r.closing_signed_JPY],
		),
	];
}
