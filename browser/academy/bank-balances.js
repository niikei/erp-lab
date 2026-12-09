function readBankBalances(ledger, asOf, through) {
	return JSON.parse(
		ledger.query(
			"/api/bank-balances",
			new URLSearchParams({ day: asOf, through }).toString(),
		),
	);
}
function bankBalanceDesk(target, getLedger, asOf, through) {
	target.replaceChildren();
	const free = target.id === "company-output";
	const heading = element("h3", "銀行が知らせる日末残高");
	const primer = element("details", "");
	primer.append(
		element("summary", "そもそも、どうして残高が三つあるの？"),
		element(
			"p",
			"通帳の残高を知りたい人、利息を検算したい人、いま送れる金額を知りたい人では、必要な数字が違います。まず誰が何を知りたいのかを確かめます。",
		),
	);
	const form = element("form", "");
	form.className = "partner-filter";
	const inquiry = element("input", ""),
		closing = element("input", "");
	inquiry.type = closing.type = "date";
	inquiry.required = closing.required = true;
	inquiry.value = asOf;
	closing.value = through;
	const go = element("button", "照会");
	go.type = "submit";
	form.append(
		glossaryField("いつまでに届いた明細を使うか", inquiry),
		glossaryField("いつの残高を調べるか", closing),
		go,
	);
	const notice = element("p", "");
	notice.setAttribute("role", "status");
	const history = element("div", "");
	history.className = "guide-actions";
	const result = element("section", "");
	result.className = "bank-balance-result";
	result.tabIndex = -1;
	target.append(heading, primer, form, notice, history, result);
	function refresh() {
		const q = readBankBalances(getLedger(), asOf, through);
		const b = q.balance;
		target.dataset.asOf = asOf;
		history.replaceChildren();
		notice.textContent =
			q.account + "　取込の照会日 " + asOf + "　／　指定した期末日 " + through;
		if (q.history.length) {
			const dates = element("select", "");
			dates.add(new Option("明細の期末日を選ぶ", ""));
			for (const date of q.history) dates.add(new Option(date, date));
			dates.value = b?.closing_day || "";
			dates.onchange = () => {
				if (dates.value) {
					closing.value = dates.value;
					form.requestSubmit();
				}
			};
			history.append(glossaryField("取込済みの日付", dates));
		}
		result.replaceChildren();
		if (!b) {
			result.append(
				element(
					"p",
					"この条件で読める銀行明細はまだありません。残高は未確認です。",
				),
			);
			if (free) {
				addButton(result, "銀行明細を取り込む", () => runCompany("F1680"));
				addButton(result, "見本の口座で残高を調べる", () =>
					startGuidedWork(trackMap.get("bank-balances")),
				);
			}
			return;
		}
		result.append(
			element("h4", b.closing_day + " 終了時点"),
			element(
				"p",
				"銀行明細 " +
					b.statement +
					"　通番 " +
					b.sequence +
					"　取込日 " +
					b.imported,
			),
		);
		if (b.closing_day !== through)
			result.append(
				element(
					"p",
					"指定日の明細は未着です。直近に確認できた期末日を表示しています。",
				),
			);
		const totals = element("dl", "");
		totals.className = "bank-totals";
		for (const [label, key, amount, source] of [
			[
				"銀行記帳残高",
				"closing-ledger-balance",
				b.booked,
				"銀行が明細の CLBD で通知",
			],
			[
				"起算日残高",
				"closing-value-date-balance",
				b.value_dated,
				"記帳残高から起算日前の明細を除いて計算",
			],
			[
				"利用可能残高",
				"closing-available-balance",
				b.available,
				b.reported_available === null
					? "取込記録に CLAV がなく、起算日残高を転記した値"
					: "銀行が明細の CLAV で通知",
			],
		]) {
			const pair = element("div", ""),
				name = element("dt", ""),
				value = element("dd", "");
			name.append(termLink(label, key));
			value.append(element("strong", displayYen(amount)), element("p", source));
			pair.append(name, value);
			totals.append(pair);
		}
		result.append(
			totals,
			element("h4", "起算日の差を確かめる"),
			element(
				"p",
				displayYen(b.booked) +
					" − (" +
					displayYen(b.future_bookings) +
					") ＝ " +
					displayYen(b.value_dated),
			),
		);
		for (const row of b.adjustments) {
			const line = element(
				"p",
				row.reference +
					"　" +
					displayYen(row.signed) +
					"　記帳 " +
					row.booking_day +
					" → 起算 " +
					row.value_day +
					"　明細 " +
					row.statement,
			);
			if (free)
				addButton(line, "この入出金の照合を開く", () =>
					runCompany("F1520 " + asOf + " " + row.item),
				);
			result.append(line);
		}
		if (!b.adjustments.length)
			result.append(
				element("p", "この期末より後の起算日を持つ入出金はありません。"),
			);
		if (b.missing_value_dates)
			result.append(
				element(
					"p",
					"起算日の記載がない入出金が " +
						b.missing_value_dates +
						" 件あります。教材では記帳日に効力が生じたと仮定しています。",
				),
			);
		if (free)
			addButton(result, "元の銀行明細表を照会", () =>
				runCompany("F1564 " + asOf + " " + b.document),
			);
	}
	form.onsubmit = (event) => {
		event.preventDefault();
		if (
			!calendarDate(inquiry.value) ||
			!calendarDate(closing.value) ||
			closing.value > inquiry.value
		) {
			notice.textContent =
				"明細の期末日には照会日以前の日付を指定してください。";
			return;
		}
		asOf = inquiry.value;
		through = closing.value;
		if (free) {
			practiceState.reportDate = asOf;
			practiceState.balanceDay = through;
			savePractice();
		}
		refresh();
		const first = result.querySelector("h4") || result;
		first.tabIndex = -1;
		first.focus();
	};
	target.refreshBalances = refresh;
	refresh();
}
function bankBalanceSteps() {
	return [
		[
			"2026-10-31",
			"通帳を読む",
			"10月31日、銀行が通帳に載せた日末残高と、起算日で読んだ残高を順に答える。",
			"銀行は80,000円の引落を記帳しました。利息の計算に使う日は11月2日です。",
			"20000 100000",
			(b) => b.booked + " " + b.value_dated,
		],
		[
			"2026-11-01",
			"昨日の引落を探す",
			"11月1日の起算日残高で、差し引いた二件の銀行参照番号を記帳日順に答える。",
			"別の日に記帳された入出金も、起算日がまだ先なら同じ計算に入ります。",
			"SW-31 RX-01",
			(b) => b.adjustments.map((x) => x.reference).join(" "),
		],
		[
			"2026-11-01",
			"送金担当に答える",
			"銀行が11月1日に利用できると明記した金額と、その根拠となる4文字の残高コードを答える。",
			"金額がゼロという通知にも意味があります。銀行がどの種類の残高を知らせたかを見ます。",
			"0 CLAV",
			(b) => b.reported_available + " CLAV",
		],
		[
			"2026-11-03",
			"残高の出どころを引き継ぐ",
			"両方の起算日を迎えた。11月3日の利用可能残高と、その値が銀行の明示額か計算値のコピーかを BANK または COPY で答える。",
			"入出金がない日でも日末明細が届きます。利用可能残高の欄には、その額がどこから来たかが添えてあります。",
			"35000 COPY",
			(b) => b.available + (b.reported_available === null ? " COPY" : " BANK"),
		],
	].map(([through, title, brief, notes, example, answer]) => ({
		...step(
			title,
			brief,
			"調べた値を空白で区切って入力",
			notes,
			(raw, env) => {
				const b = readBankBalances(env.db, "2026-11-04", through).balance;
				must(
					canon(raw) === answer(b),
					"期末日と金額の出どころを確認してください。",
				);
				return { message: title + "　確認済み" };
			},
			example,
		),
		bankBalanceDay: through,
	}));
}
