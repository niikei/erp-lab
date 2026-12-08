const statementCodes = ["F.01", "F0708", "W0161"];

function statementSelection(args, defaultDay) {
	const rest = [...args];
	const takeDate = () => {
		if (!/^\d{4}-/.test(rest[0] || "")) return "";
		const value = rest.shift();
		must(calendarDate(value), "日付は YYYY-MM-DD で指定してください。");
		return value;
	};
	const takeLedger = () =>
		/^(0L|MG)$/i.test(rest[0] || "") ? rest.shift().toUpperCase() : "";
	const day = takeDate() || defaultDay;
	const comparison = takeDate();
	const ledger = takeLedger() || "0L";
	const otherLedger = takeLedger();
	must(
		!otherLedger || comparison,
		"比較元帳を指定するときは比較日も入力してください。",
	);
	return {
		day,
		comparison,
		ledger,
		otherLedger: otherLedger || ledger,
		item: canon(rest.join(" ")),
	};
}

function statementArgs(scope) {
	return [
		scope.day,
		scope.comparison,
		scope.ledger,
		scope.comparison && scope.otherLedger,
		scope.item,
	].filter(Boolean);
}

function statementRows(db, scope) {
	if (scope.comparison)
		return queryRows(db, "/api/statement-comparison", {
			day: scope.day,
			ledger: scope.ledger,
			comparison_day: scope.comparison,
			comparison_ledger: scope.otherLedger,
		});
	return reportRows(db, scope.day, "fsv", { ledger: scope.ledger }).map(
		(row) => ({ ...row, reporting_JPY: row.amount_JPY }),
	);
}

const statementSections = {
	asset: "資産",
	claim: "負債・純資産",
	revenue: "収益",
	expense: "費用",
	total: "合計",
};
function statementDesk(target, getLedger, company, scope, onSearch) {
	const form = element("form", "");
	form.className = "partner-filter";
	function dateInput(value, required) {
		const field = element("input", "");
		field.type = "date";
		field.value = value;
		field.required = required;
		return field;
	}
	function ledgerSelect(value) {
		const field = element("select", "");
		for (const code of ["0L", "MG"]) field.add(new Option(code, code));
		field.value = value;
		return field;
	}
	const day = dateInput(scope.day, true),
		comparison = dateInput(scope.comparison, false);
	const ledger = ledgerSelect(scope.ledger),
		other = ledgerSelect(scope.otherLedger);
	other.disabled = !comparison.value;
	comparison.oninput = () => {
		other.disabled = !comparison.value;
	};
	const item = element("select", "");
	const rows = statementRows(getLedger(), scope);
	item.add(new Option("全項目", ""));
	for (const row of rows)
		item.add(new Option(row.node + "　" + row.label, row.node));
	if (
		scope.item &&
		!Array.from(item.options).some((o) => o.value === scope.item)
	)
		item.add(new Option(scope.item, scope.item));
	item.value = scope.item;
	const submit = element("button", "照会");
	submit.type = "submit";
	form.append(
		glossaryField("報告日", day, "key-date"),
		glossaryField("報告元帳", ledger, "ledger"),
		glossaryField("比較日", comparison, "comparison-period"),
		glossaryField("比較元帳", other, "ledger"),
		glossaryField("表示項目", item, "financial-statement-item"),
		submit,
	);
	form.onsubmit = async (event) => {
		event.preventDefault();
		await onSearch(
			statementArgs({
				day: day.value,
				comparison: comparison.value,
				ledger: ledger.value,
				otherLedger: other.value,
				item: item.value,
			}),
		);
		$(target.id)?.querySelector(".statement-results h3")?.focus();
	};
	const results = element("section", "");
	results.className = "statement-results";
	target.replaceChildren(form, results);
	const opened = new Set();
	let accountPanel = null;
	function openAccount(node, code, at, book, key) {
		opened.add(node);
		form.hidden = true;
		const back = element("button", "← 財務諸表に戻る");
		back.type = "button";
		accountPanel = element("section", "");
		results.replaceChildren(back, accountPanel);
		function display(opts) {
			accountBalanceDesk(
				accountPanel,
				getLedger,
				company,
				balanceSelection(opts, at),
				display,
			);
		}
		if (node === "SYS.BF") {
			const end =
				String(Number(at.slice(0, 4)) - 1).padStart(4, "0") + "-12-31";
			function carryDetail() {
				const rows = queryRows(getLedger(), "/api/account", {
					day: end,
					code,
					ledger: book,
				});
				const keys = new Set(
					Array.from(
						accountPanel.querySelectorAll("details[open]"),
						(d) => d.dataset.trace,
					),
				);
				const focus = document.activeElement?.closest("details")?.dataset.trace;
				accountPanel.replaceChildren(
					element("h3", code + "　" + end + " までの全仕訳　" + book),
				);
				for (const r of rows) {
					const key = JSON.stringify([r.id, r.ordinal]);
					accountPanel.append(
						documentTraceDetails(
							getLedger,
							end,
							[
								r.day,
								"行 " + r.ordinal,
								"借方正 " + displayYen(r.debit_minus_credit),
							].join("　"),
							r.id,
							key,
							keys.has(key),
						),
					);
				}
				Array.from(accountPanel.querySelectorAll("details"))
					.find((e) => e.dataset.trace === focus)
					?.querySelector("summary")
					?.focus({ preventScroll: true });
			}
			accountPanel.refreshBalances = carryDetail;
			carryDetail();
		} else display([code, at, book]);
		back.onclick = () => {
			accountPanel = null;
			form.hidden = false;
			refresh();
			Array.from(results.querySelectorAll("[data-source]"))
				.find((e) => e.dataset.source === key)
				?.focus();
		};
		back.focus();
	}
	function refresh(initialRows) {
		if (accountPanel) {
			accountPanel.refreshBalances?.();
			return;
		}
		const focused = document.activeElement;
		const key = results.contains(focused)
			? focused.dataset.source || focused.closest("details")?.dataset.item
			: null;
		const data = initialRows || statementRows(getLedger(), scope);
		const heading = element("h3", [company, data[0].version, "JPY"].join("　"));
		heading.tabIndex = -1;
		const periods = [[scope.day, scope.ledger, "報告"]];
		if (scope.comparison)
			periods.push([scope.comparison, scope.otherLedger, "比較"]);
		results.replaceChildren(
			heading,
			element(
				"p",
				periods
					.map(([at, book, label]) => label + "　" + at + "　" + book)
					.join("　／　"),
			),
		);
		const visible = data.filter(
			(r) =>
				!scope.item ||
				[r.node, r.label, r.section, r.version].some(
					(v) => canon(v) === scope.item,
				),
		);
		if (!visible.length)
			results.append(
				element("p", "この財務諸表バージョンに該当する表示項目はありません。"),
			);
		const snapshots = new Map();
		function evidence(at, book) {
			const k = at + book;
			if (!snapshots.has(k))
				snapshots.set(k, {
					map: reportRows(getLedger(), at, "fsv-map", { ledger: book }),
					carry: reportRows(getLedger(), at, "carryforward", { ledger: book }),
				});
			return snapshots.get(k);
		}
		for (const row of visible) {
			const panel = element("details", "");
			panel.dataset.item = row.node;
			const summary = element("summary", "");
			summary.append(element("strong", row.node + "　" + row.label));
			const amounts = element("span", "");
			amounts.className = "statement-amounts";
			const cols = [["報告", row.reporting_JPY]];
			if (scope.comparison)
				cols.push(["比較", row.comparison_JPY], ["差額", row.difference_JPY]);
			for (const [label, val] of cols)
				amounts.append(element("span", label + " " + displayYen(val)));
			summary.append(amounts);
			panel.append(summary);
			function sources() {
				if (!panel.open || !panel.isConnected || panel.childElementCount > 1)
					return;
				for (const [i, [at, book, label]] of periods.entries()) {
					const lines = element("section", "");
					lines.append(
						element(
							"h4",
							[label, at, book, statementSections[row.section]].join("　"),
						),
					);
					const amountKey = i === 0 ? "reporting_JPY" : "comparison_JPY";
					if (["SYS.A", "SYS.C", "SYS.PL", "SYS.CY"].includes(row.node)) {
						const sections =
							row.node === "SYS.A"
								? ["asset"]
								: row.node === "SYS.C"
									? ["claim"]
									: ["revenue", "expense"];
						for (const sub of data.filter(
							(s) => sections.includes(s.section) && s[amountKey] !== "0",
						)) {
							const sign = sub.section === "expense" ? -1n : 1n;
							const amount = displayYen(sign * BigInt(sub[amountKey]));
							const button = addButton(
								lines,
								[sub.node, sub.label, amount].join("　"),
								async () => {
									await onSearch(statementArgs({ ...scope, item: sub.node }));
									$(target.id)
										?.querySelector(
											".statement-results details[open] > summary",
										)
										?.focus();
								},
							);
							button.dataset.source = [row.node, label, sub.node].join("/");
						}
						if (lines.childElementCount === 1)
							lines.append(element("p", "この側の構成項目はすべて零です。"));
					} else {
						const { map, carry } = evidence(at, book);
						const carried = row.node === "SYS.BF";
						const entries = carried
							? carry.filter((r) => r.destination === "RE-BF")
							: map.filter((r) => r.selected_node === row.node);
						for (const r of entries) {
							const code = carried ? r.source_code : r.code;
							const signed = BigInt(
								carried ? r.opening_signed_JPY : r.signed_JPY,
							);
							const display =
								(["claim", "revenue"].includes(row.section) ? -1n : 1n) *
								signed;
							const key = [row.node, label, code].join("/");
							const entry = element("div", "");
							const btn = addButton(entry, code + "　" + r.account, () =>
								openAccount(row.node, code, at, book, key),
							);
							btn.dataset.source = key;
							entry.className = "statement-source";
							entry.append(
								element(
									"span",
									(carried ? "前年度末までの累計 " : "借方正 ") +
										displayYen(signed),
								),
								element("span", "表示額 " + displayYen(display)),
							);
							lines.append(entry);
						}
						if (!entries.length)
							lines.append(
								element(
									"p",
									carried
										? "この年度の繰越損益はありません。"
										: "この日にこの項目へ割り当てられた勘定はありません。",
								),
							);
					}
					panel.append(lines);
				}
			}
			panel.ontoggle = () => {
				if (!panel.isConnected) return;
				if (panel.open) {
					opened.add(row.node);
					sources();
				} else opened.delete(row.node);
			};
			panel.open =
				opened.has(row.node) ||
				(!!initialRows && !!scope.item && visible.length === 1);
			results.append(panel);
			sources();
		}
		if (key) {
			const next = Array.from(
				results.querySelectorAll("[data-source],details"),
			).find((e) => e.dataset.source === key || e.dataset.item === key);
			(next?.querySelector("summary") || next)?.focus({ preventScroll: true });
		}
	}
	target.refreshStatement = refresh;
	refresh(rows);
}

function showStatementLesson(code, args) {
	const scope = statementSelection(args, "2027-01-04");
	const panel = element("section", "");
	panel.id = "statement-investigation";
	panel.dataset.scope = JSON.stringify(scope);
	$("screen").replaceChildren(element("h3", code + "　財務諸表"), panel);
	statementDesk(
		panel,
		() => db,
		"L001",
		scope,
		(opts) => submit([code, ...opts].join(" ")),
	);
}

function statementLessonSteps() {
	function task(
		title,
		brief,
		prompt,
		hint,
		day,
		comparison,
		answer,
		reportingLedger = "0L",
	) {
		return {
			...step(title, brief, prompt, hint, (raw, env) => {
				const value = $("statement-investigation")?.dataset.scope;
				const scope = value && JSON.parse(value);
				must(
					scope &&
						scope.day === day &&
						scope.comparison === comparison &&
						scope.ledger === reportingLedger &&
						scope.otherLedger === "0L",
					"先に指定の報告日・比較日と元帳で照会してください（報告 " +
						reportingLedger +
						"、比較 0L）。",
				);
				const rows = new Map(
					statementRows(env.db, scope).map((r) => [r.node, r]),
				);
				const expected = answer(rows, env.db).join(" ");
				must(
					canon(raw) === canon(expected),
					"報告と比較の順、借方正の勘定残高、財務諸表の表示方向を確かめてください。",
				);
				return { message: day + "　" + expected };
			}),
			statementDesk: true,
		};
	}
	return [
		task(
			"12月末の口座を探す",
			"12月31日を単独で照会し、銀行 1000 の借方正の残高、表示された項目コード、その表示額を伝えよ。",
			"勘定残高　表示項目　表示額",
			"F.01 2026-12-31 L.OD で借越の内訳を開ける。",
			"2026-12-31",
			"",
			(rows, db) => {
				const bank = reportRows(db, "2026-12-31", "fsv-map").find(
					(r) => r.code === "1000",
				);
				return [
					bank.signed_JPY,
					bank.selected_node,
					rows.get(bank.selected_node).reporting_JPY,
				];
			},
		),
		task(
			"二つの表示項目から入金を復元する",
			"1月4日を報告日、12月31日を比較日とする。A.CASH の表示差、L.OD の表示差、銀行勘定の純増額を求めよ。",
			"預金の差　借越の差　純増額",
			"F0708 2027-01-04 2026-12-31 を実行する。借越の表示額は負債を正とする。",
			"2027-01-04",
			"2026-12-31",
			(rows) => {
				const cash = BigInt(rows.get("A.CASH").difference_JPY),
					overdraft = BigInt(rows.get("L.OD").difference_JPY);
				return [cash, overdraft, cash - overdraft];
			},
		),
		task(
			"繰越損失の根拠を照会する",
			"1月4日と12月31日の比較を開く。報告側の繰越利益、前年までの損失を生じた費用伝票番号、報告側の当年度利益を答えよ。",
			"繰越利益　費用伝票　当年度利益",
			"SYS.BF の報告側で 5100 を選び、前年度末までの仕訳を開く。",
			"2027-01-04",
			"2026-12-31",
			(rows, db) => {
				const doc = queryRows(db, "/api/account", {
					day: "2026-12-31",
					code: "5100",
					ledger: "0L",
				}).find((r) => r.kind === "expense");
				return [
					rows.get("SYS.BF").reporting_JPY,
					doc.id,
					rows.get("SYS.CY").reporting_JPY,
				];
			},
		),
		task(
			"入金日の資産計を説明する",
			"1月4日の報告を1月3日と比較せよ。入金伝票番号、売掛金の表示差、資産計の差、当年度利益の差を順に答えよ。",
			"入金伝票　売掛金の差　資産計の差　利益の差",
			"W0161 2027-01-04 2027-01-03 で A.CASH の報告側を開く。入金時には借越が解消している。",
			"2027-01-04",
			"2027-01-03",
			(rows, db) => {
				const doc = queryRows(db, "/api/account", {
					day: "2027-01-04",
					code: "1000",
					ledger: "0L",
				}).find((r) => r.kind === "cash");
				return [
					doc.id,
					rows.get("A.TRADE").difference_JPY,
					rows.get("SYS.A").difference_JPY,
					rows.get("SYS.PL").difference_JPY,
				];
			},
		),
		task(
			"同じ日の利益が元帳によって違う理由",
			"1月4日の当年度利益をMGと0Lの順で比較する。MGだけにある費用の根拠伝票番号、MGの利益、0Lの利益、利益の差額を報告せよ。",
			"調整伝票　MG利益　0L利益　差額",
			"W0161 2027-01-04 2027-01-04 MG 0L SYS.PL を実行し、報告側の P.OPER から勘定 5120 をたどる。",
			"2027-01-04",
			"2027-01-04",
			(rows, db) => {
				const doc = queryRows(db, "/api/account", {
					day: "2027-01-04",
					code: "5120",
					ledger: "MG",
				}).find((r) => r.kind === "adjust");
				const profit = rows.get("SYS.PL");
				return [
					doc.id,
					profit.reporting_JPY,
					profit.comparison_JPY,
					profit.difference_JPY,
				];
			},
			"MG",
		),
	];
}
