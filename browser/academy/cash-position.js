function readCashPosition(ledger, day) {
	return JSON.parse(
		ledger.query("/api/cash-position", new URLSearchParams({ day }).toString()),
	);
}
function cashPositionDesk(
	root,
	getLedger,
	asOf,
	profile,
	lessonAction,
	profiles = cashProfiles([]),
) {
	const free = root.id === "company-output";
	const lessonDay = asOf;
	const heading = element("h3", "短期資金ポジション");
	const primer = element("details", "");
	primer.append(
		element("summary", "そもそも、引落を二度数えるってどういうこと？"),
		element(
			"p",
			"銀行が振込を引き落とすと、通帳の残高はすでにその分だけ減っています。会社側の支払予定にも同じ振込が残っていたら、もう一度引く前に、振込番号を照合します。",
		),
	);
	const form = element("form", "");
	form.className = "partner-filter";
	const date = element("input", "");
	date.type = "date";
	date.required = true;
	date.value = asOf;
	const view = element("select", "");
	function options() {
		view.replaceChildren();
		for (const p of profiles.values())
			view.add(new Option(p.id + "　" + p.name, p.id));
		view.value = profile;
	}
	options();
	const run = element("button", "照会");
	run.type = "submit";
	form.append(
		glossaryField("照会日", date),
		glossaryField(
			"資金ポジションのプロファイル",
			view,
			"cash-position-profile",
		),
		run,
	);
	const panel = element("section", "");
	panel.className = "bank-balance-result";
	const notice = element("p", "");
	notice.setAttribute("role", "status");
	root.replaceChildren(heading, primer, form, panel, notice);
	if (free)
		addButton(root, "F5399 でプロファイルの定義を開く", () =>
			runCompany("F5399 " + profile),
		);
	const company = companyCode;
	async function write(verb, operands) {
		if (!free) {
			if (asOf !== lessonDay) {
				notice.textContent =
					"この当番の処理日は " +
					lessonDay +
					" です。照会日を戻してから確認してください。";
				return;
			}
			const command = verb === "flow-match" ? "MATCH" : "UNMATCH";
			await submit([command, ...operands].join(" "));
			return;
		}
		if (!root.isConnected || companyCode !== company || companyPosting) return;
		try {
			const posted = await postCompany((events, ledger) => {
				const q = readCashPosition(ledger, asOf);
				const [id, item] = operands;
				const previous = q.history.findLast((h) =>
					verb === "flow-match"
						? h.payment === id && h.item === item && !h.reset && h.day === asOf
						: h.id === id && h.reset_day === asOf,
				);
				const doc = previous
					? verb === "flow-match"
						? previous.id
						: previous.reset
					: nextCompanyId(events);
				return [asOf, doc, verb, ...operands].join(" ");
			});
			if (!posted || !root.isConnected) return;
			refresh();
			notice.textContent =
				(posted.existing ? "受付済み　" : "資金照合の記録を保存　") +
				splitEvent(posted.line).id;
			if (!posted.existing) receiptEffect("recorded", $("company-receipt"));
			notice.tabIndex = -1;
			notice.focus();
		} catch (e) {
			notice.textContent = e.message;
		}
	}
	function refresh() {
		const q = readCashPosition(getLedger(), asOf);
		root.dataset.asOf = asOf;
		panel.replaceChildren(element("h4", q.company + "　" + asOf + " の資金"));
		panel.append(
			element("p", "対象はこの会社の円口座と、実行済みの会社間振込です。"),
		);
		if (q.balance) {
			const amounts = element("dl", "");
			amounts.className = "bank-totals";
			for (const [name, value] of [
				["銀行の日末残高", q.balance.booked],
				["引落記帳待ちの振込", q.pending],
				["うち銀行残高に反映済み（資金照合で確認）", q.confirmed],
				[
					profile + " 資金ポジション",
					profiles.get(profile).consider ? q.reconciled : q.raw,
				],
			]) {
				const pair = element("div", "");
				pair.append(element("dt", name), element("dd", displayYen(value)));
				amounts.append(pair);
			}
			panel.append(
				amounts,
				element(
					"p",
					"銀行側の起点　" +
						q.balance.statement +
						"　期末 " +
						q.balance.closing_day +
						"　取込 " +
						q.balance.imported,
				),
			);
			const selected = profiles.get(profile);
			panel.append(
				element(
					"p",
					selected.name +
						"　日末照合 " +
						(selected.consider ? "考慮" : "考慮しない") +
						(selected.rev ? "　定義の版 " + selected.rev : ""),
				),
			);
			if (free)
				addButton(panel, "銀行残高の出どころを開く", () =>
					runCompany("F5175 " + asOf + " " + q.balance.closing_day),
				);
		} else
			panel.append(
				element(
					"p",
					"この照会日には銀行の日末残高が届いていません。資金ポジションは未確認です。",
				),
			);
		panel.append(element("h4", "支払実行と銀行の引落"));
		if (!q.payments.length)
			panel.append(element("p", "未記帳の振込はありません。"));
		for (const payment of q.payments) {
			panel.append(
				element(
					"strong",
					payment.payment +
						"　" +
						payment.reference +
						"　" +
						displayYen(payment.signed),
				),
				element(
					"p",
					"支払日 " +
						payment.run_day +
						"　依頼 " +
						payment.request +
						"　受取会社 " +
						payment.receiver,
				),
			);
			if (payment.confirmation)
				panel.append(
					element(
						"p",
						"資金照合済み　" +
							payment.confirmation +
							"　銀行明細 " +
							payment.statement_item,
					),
				);
			if (!payment.candidates.length)
				panel.append(
					element("p", "金額・向き・記帳日が合う銀行明細は未着です。"),
				);
			for (const c of payment.candidates) {
				const line = element("div", "");
				line.className = "statement-item";
				line.append(
					element("strong", c.bank_ref + "　" + displayYen(payment.signed)),
					element("span", "記帳 " + c.booking_day + "　" + c.statement),
					element(
						"span",
						"EndToEndId　" +
							(c.ids.map((id) => id || "記載なし").join(" ／ ") || "記載なし"),
					),
					element("span", "明細ID　" + c.item),
				);
				if (c.occupied) line.append(element("span", "ほかの処理で使用済み"));
				if (!payment.confirmation && (free || lessonAction === "match"))
					addButton(line, "この引落を " + payment.payment + " と照合", () =>
						write("flow-match", [payment.payment, c.item]),
					);
				panel.append(line);
			}
		}
		if (q.history.length) {
			panel.append(element("h4", "資金照合の履歴"));
			for (const h of q.history) {
				const p = element(
					"p",
					h.day +
						"　" +
						h.id +
						"　" +
						h.payment +
						" ↔ " +
						h.item +
						(h.reset ? "　解除 " + h.reset_day + " " + h.reset : "　確認済み"),
				);
				if (!h.reset && (free || lessonAction === "unmatch"))
					addButton(p, "資金照合 " + h.id + " を解除", () =>
						write("flow-unmatch", [h.id]),
					);
				panel.append(p);
			}
		}
		if (free && q.payments.length)
			addButton(panel, "F111 で支払実行と銀行引落を確認", () =>
				runCompany("F111"),
			);
		if (free && !q.balance)
			addButton(panel, "二件の引落を見本の帳簿で調べる", () =>
				startGuidedWork(trackMap.get("cash-position")),
			);
	}
	form.onsubmit = (e) => {
		e.preventDefault();
		if (!calendarDate(date.value)) return;
		asOf = date.value;
		profile = view.value;
		if (free) {
			practiceState.reportDate = asOf;
			practiceState.cashPositionProfile = profile;
			savePractice();
		}
		refresh();
		const title = panel.querySelector("h4");
		title.tabIndex = -1;
		title.focus();
	};
	root.refreshCashPosition = refresh;
	root.refreshCashProfiles = async () => {
		const next = await deskRegister(cashProfileKey);
		if (root.isConnected) {
			profiles = cashProfiles(next);
			options();
			refresh();
		}
	};
	refresh();
}
function cashPositionSteps() {
	const source = "BS-2026-11-01-104.1";
	const stages = [
		[
			"2026-11-02",
			"通帳と振込予定を読む",
			"銀行の日末残高と、未記帳の振込を全額差し引いた RAW の資金ポジションを答える。",
			"銀行では同額の二件がすでに記帳されています。会社側で引落記帳を待つ支払実行は一件です。",
			"40000 5000",
			(q) => q.balance.booked + " " + q.raw,
		],
		[
			"2026-11-03",
			"支払と引落を結ぶ",
			"PAY の EndToEndId を二件の引落と比べ、一致した明細を選んで照合する。",
			"二件とも35,000円です。金額に加えて支払日、銀行の記帳日と振込参照を見てください。",
			"MATCH PAY " + source,
			"flow-match",
		],
		[
			"2026-11-03",
			"二つのプロファイルを比較する",
			"自分で定義した SHIFT と、予定をすべて含む RAW の順に資金ポジションを答える。",
			"資金照合は予測の重複を除く操作です。この操作で会社の預金勘定にはまだ仕訳が立ちません。",
			"40000 5000",
			(q) => q.reconciled + " " + q.raw,
		],
		[
			"2026-11-04",
			"照合を解除して履歴をたどる",
			"取引先への照会中は確認を保留する。履歴から資金照合を解除する。",
			"解除日より前を照会すれば、当時の確認結果も再現できます。",
			"UNMATCH CM-03",
			"flow-unmatch",
		],
		[
			"2026-11-05",
			"回答を受けて再確認する",
			"銀行から TOP-1101 の回答が来た。正しい明細をもう一度照合する。",
			"前回の解除は履歴に残ります。",
			"MATCH PAY " + source,
			"flow-match",
		],
		[
			"2026-11-06",
			"会社側の引落を記帳する",
			"確認済みの明細で F111 の出金仮勘定を消し、会社の預金を減らす。BOOK 支払ID 明細ID を入力する。",
			"ここで借方は出金仮勘定、貸方は預金です。資金照合と銀行引落の仕訳は別の日にも処理できます。",
			"BOOK PAY " + source,
			"transfer-debit",
		],
		[
			"2026-11-06",
			"翌当番へ残高を伝える",
			"引落記帳後の SHIFT と RAW の資金ポジションを答える。",
			"銀行残高はすでに引落を含み、会社側にも引落記帳待ちの振込は残っていません。",
			"40000 40000",
			(q) => q.reconciled + " " + q.raw,
		],
	].map(([date, title, brief, notes, example, action], i) => ({
		...step(
			title,
			brief,
			typeof action === "function"
				? "金額を空白で区切って入力"
				: "操作と受付ID",
			notes,
			(raw, env) => {
				const q = readCashPosition(env.peer, date);
				if (typeof action === "function") {
					must(
						canon(raw) === action(q),
						"照会日とプロファイルを確認してください。",
					);
					return { message: notes };
				}
				const [verb, ...parts] = tokens(raw.trim());
				const op = {
					"flow-match": "MATCH",
					"flow-unmatch": "UNMATCH",
					"transfer-debit": "BOOK",
				}[action];
				must(
					canon(verb) === op &&
						parts.length === (action === "flow-unmatch" ? 1 : 2),
					"操作と受付IDを確認してください。",
				);
				const doc = ["", "CM-03", "", "RESET-04", "CM-05", "BOOK-06"][i];
				return {
					event: [date, doc, action, ...parts].join(" "),
					company: "HQ",
					message: notes,
				};
			},
			example,
		),
		positionDay: date,
		positionAction:
			action === "flow-match"
				? "match"
				: action === "flow-unmatch"
					? "unmatch"
					: null,
	}));
	stages.splice(2, 0, {
		...step(
			"自分の照会条件を作る",
			"F5399 で当番用の定義 SHIFT を作る。名称を付け、日末の資金照合を考慮する設定で保存する。",
			"PROFILE ID EOD 名称",
			"この演習の手帳に保存した条件を、次の残高照会で使います。",
			(raw) => {
				const [verb, key, option, ...words] = tokens(raw.trim()),
					name = words.join(" ");
				must(
					canon(verb) === "PROFILE" &&
						canon(key) === "SHIFT" &&
						canon(option) === "EOD" &&
						name.length > 0 &&
						name.length <= 60,
					"ID は SHIFT、日末の資金照合は考慮する設定にし、名称を入力してください。",
				);
				return {
					positionProfile: { id: "SHIFT", name, consider: true, rev: 1 },
					message: "SHIFT の定義を当直手帳に保存しました。",
				};
			},
			"PROFILE SHIFT EOD 親会社の資金当番",
		),
		positionProfileEditor: true,
	});
	return stages;
}
const cashProfileKey = "cash-position/profiles";
function cashProfiles(history) {
	const profiles = new Map([
		[
			"EOD",
			{ id: "EOD", name: "日末の資金照合を考慮", consider: true, rev: 0 },
		],
		[
			"RAW",
			{ id: "RAW", name: "照合前の予定も全件表示", consider: false, rev: 0 },
		],
	]);
	for (const row of history) profiles.set(row.id, row);
	return profiles;
}
async function profileEditor(root, initial = "") {
	const lesson = root.id === "screen";
	const history = lesson
		? record.positionProfile
			? [record.positionProfile]
			: []
		: await deskRegister(cashProfileKey);
	if (!root.isConnected) return;
	const profiles = cashProfiles(history);
	const picker = element("select", "");
	picker.add(new Option("プロファイルを新規作成", ""));
	for (const p of profiles.values())
		picker.add(new Option(p.id + "　" + p.name, p.id));
	const form = element("form", "");
	form.className = "guide-entry";
	const id = element("input", ""),
		name = element("input", ""),
		consider = element("input", "");
	id.required = name.required = true;
	id.maxLength = 16;
	name.maxLength = 60;
	consider.type = "checkbox";
	const save = element("button", "定義を保存");
	save.type = "submit";
	const status = element("p", "");
	status.setAttribute("role", "status");
	root.replaceChildren(
		element("h3", "日末資金ポジションのプロファイル"),
		element(
			"p",
			lesson
				? "照合済みの振込を予定から除く条件を、この当番の手帳に保存します。"
				: "照合済みの振込を予定から除くかを設定します。この定義は同じブラウザの親会社・工場で共通です。",
		),
		glossaryField("定義を選ぶ", picker),
		form,
		status,
	);
	form.append(
		glossaryField("プロファイルID", id, "cash-position-profile"),
		glossaryField("名称", name),
		glossaryField(
			"日末の資金照合を考慮する",
			consider,
			"cash-flow-reconciliation",
		),
		save,
	);
	let current;
	function select(key) {
		current = profiles.get(key);
		picker.value = key;
		id.value = current?.id || "";
		name.value = current?.name || "";
		consider.checked = current?.consider ?? true;
		id.readOnly = Boolean(current);
		const fixed = current?.rev === 0;
		name.readOnly = consider.disabled = save.disabled = fixed;
		status.textContent = fixed
			? "教材標準の定義です。新規作成を選ぶと自分の定義を保存できます。"
			: current
				? "保存済みの版　" + current.rev
				: "IDは英字で始まる16文字以内の英数字を指定してください。";
	}
	picker.onchange = () => select(picker.value);
	if (initial && !profiles.has(initial)) {
		select("");
		id.value = initial;
	} else select(initial);
	form.onsubmit = async (e) => {
		e.preventDefault();
		if (save.disabled) return;
		save.disabled = true;
		try {
			const key = canon(id.value),
				label = name.value.trim(),
				flag = consider.checked;
			must(
				/^[A-Z][A-Z0-9]{0,15}$/.test(key) &&
					!["EOD", "RAW"].includes(key) &&
					label &&
					label.length <= 60,
				"固有のIDと60文字以内の名称を入力してください。",
			);
			const expected = current?.rev || 0;
			if (lesson) {
				await submit(["PROFILE", key, flag ? "EOD" : "RAW", label].join(" "));
				return;
			}
			let added = false;
			const rows = await deskRegister(cashProfileKey, (rows) => {
				const prior = rows.findLast((p) => p.id === key);
				if (prior?.name === label && prior?.consider === flag) return null;
				must(
					(prior?.rev || 0) === expected,
					"このIDは別の編集で更新されました。保存済みの定義を読み直してください。",
				);
				added = true;
				return { id: key, name: label, consider: flag, rev: expected + 1 };
			});
			if (added) notifyRegisterChange(cashProfileKey, rows.length);
			if (!root.isConnected) return;
			await profileEditor(root, key);
			if (added) receiptEffect("recorded", $("company-receipt"));
			root.querySelector("select")?.focus();
		} catch (e) {
			status.textContent = e.message;
		} finally {
			save.disabled = false;
		}
	};
	if (lesson) return;
	addButton(root, "保存済みの定義を読み直す", () =>
		profileEditor(root, picker.value),
	);
	addButton(root, "この定義で資金を照会", () => {
		if (current) runCompany("F5380 " + workDate() + " " + current.id);
		else status.textContent = "保存済みの定義を選んでください。";
	});
}
