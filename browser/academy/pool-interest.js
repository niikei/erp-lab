function interestQuote(ledger, day, loan, from, until) {
	return JSON.parse(
		ledger.query(
			"/api/pool-interest",
			new URLSearchParams({ day, loan, from, until }).toString(),
		),
	);
}
function interestGrid(quote) {
	return {
		columns: [
			"開始日",
			"終了日（含まず）",
			"日数",
			"元本（円）",
			"年率（bp）",
			"条件伝票",
			"利息（丸め前・円）",
		],
		rows: quote.segments.map((s) => [
			s.first,
			s.until,
			s.days,
			BigInt(s.principal).toLocaleString("ja-JP"),
			s.bp,
			s.rate_doc,
			BigInt(s.weighted) % BigInt(quote.denominator) === 0n
				? (BigInt(s.weighted) / BigInt(quote.denominator)).toLocaleString(
						"ja-JP",
					)
				: BigInt(s.weighted).toLocaleString("ja-JP") +
					" / " +
					BigInt(quote.denominator).toLocaleString("ja-JP"),
		]),
	};
}
function interestRegister(ledger, day, name) {
	const data = report(ledger, day, name);
	return data.rows.map((row) =>
		Object.fromEntries(data.columns.map((key, i) => [key, row[i]])),
	);
}
function interestEvidence(ledger, day, row) {
	const detail = element("details", "");
	const contents = element("div", "");
	detail.append(
		element("summary", row.notice + "　利息伝票 " + row.doc + " の証跡"),
		contents,
	);
	detail.ontoggle = () => {
		if (!detail.open || !detail.isConnected || contents.childElementCount)
			return;
		drawJournalEntry(contents, journalEntry(ledger(), row.doc, day));
		const trace = JSON.parse(
			ledger().query(
				"/api/trace",
				new URLSearchParams({ id: row.doc, day }).toString(),
			),
		);
		const payments = trace.subsequent.rows.filter(([, , kind]) =>
			["pool-interest-pay", "pool-interest-receive"].includes(kind),
		);
		if (!payments.length) {
			contents.append(element("p", day + " までの利息決済は0件です。"));
			return;
		}
		const evidence = interestRegister(ledger(), day, "bank-evidence");
		for (const [date, doc] of payments) {
			const book = evidence.find((r) => r.side === "book" && r.doc === doc);
			const bank =
				book?.match_id &&
				evidence.find((r) => r.side === "bank" && r.match_id === book.match_id);
			contents.append(element("h4", date + "　決済伝票 " + doc));
			if (!book) continue;
			contents.append(
				element(
					"p",
					"預金増減 " +
						displayYen(book.signed_JPY) +
						"　銀行参照 " +
						book.reference,
				),
			);
			contents.append(
				element(
					"p",
					bank
						? "銀行明細 " +
								bank.doc +
								"（" +
								bank.reference +
								"）　照合伝票 " +
								bank.match_id
						: "銀行明細と未照合",
				),
			);
		}
	};
	return detail;
}
function interestDesk(root, getLedger, initial, apply, remember) {
	let day = initial.day,
		pending = false,
		lastSuggested = "",
		current = null;
	const loan = element("select", ""),
		from = element("input", ""),
		until = element("input", "");
	const previewForm = element("form", ""),
		result = element("div", ""),
		notice = element("input", ""),
		submit = element("button", "利息を計上");
	const rateForm = element("form", ""),
		effective = element("input", ""),
		rate = element("input", "");
	const settleForm = element("form", ""),
		accrual = element("select", ""),
		bankRef = element("input", ""),
		amount = element("input", "");
	const status = element("p", ""),
		seal = element("span", "");
	const history = element("div", ""),
		rates = element("div", ""),
		booking = element("form", "");
	const help = element("p", "");
	let posted = [];
	const overlapping = () =>
		posted.filter((r) => r.first_day < until.value && r.until_day > from.value);
	const showBooking = () => {
		const existing = overlapping();
		booking.hidden =
			existing.length > 0 ||
			(initial.action && initial.action !== "pool-interest");
		if (existing.length)
			status.textContent =
				"計上済みの区間を含みます。伝票 " +
				existing.map((r) => r.doc).join("、") +
				" で照合してください。";
	};
	const submitForm = (form, handler) => {
		form.onsubmit = async (e) => {
			e.preventDefault();
			if (pending) return;
			try {
				await handler();
			} catch (err) {
				status.textContent = err.message || String(err);
			}
		};
	};
	const dateInput = (input, value) => {
		input.type = "date";
		input.required = true;
		input.value = value;
	};
	const next = new Date(day + "T00:00:00Z");
	next.setUTCDate(next.getUTCDate() + 1);
	dateInput(from, initial.from || day.slice(0, 7) + "-01");
	dateInput(until, initial.until || next.toISOString().slice(0, 10));
	dateInput(effective, day);
	notice.required = bankRef.required = rate.required = amount.required = true;
	rate.inputMode = amount.inputMode = "numeric";
	status.setAttribute("role", "status");
	seal.className = "bank-work-seal";
	seal.hidden = true;
	for (const form of [previewForm, booking, rateForm, settleForm])
		form.className = "partner-filter";
	const previewButton = element("button", "利息を試算");
	previewForm.append(
		glossaryField("元の貸借伝票", loan),
		glossaryField("開始日", from),
		glossaryField("終了日（含まず）", until),
		previewButton,
	);
	booking.append(glossaryField("利息通知の参照", notice), submit);
	rateForm.append(
		glossaryField("利率の適用開始日", effective),
		glossaryField("年利（bp）", rate, "basis-point"),
		element("button", "条件を登録"),
	);
	settleForm.append(
		glossaryField("未決済の利息伝票", accrual),
		glossaryField("銀行参照", bankRef),
		glossaryField("決済額（円）", amount),
		element("button", "利息の入出金を転記"),
	);
	const conditions = element("details", "");
	rateForm.hidden = Boolean(initial.action);
	conditions.append(
		element("summary", "契約利率と適用開始日"),
		rates,
		rateForm,
	);
	const historyBox = element("details", "");
	historyBox.open = true;
	historyBox.append(element("summary", "利息の計上・決済履歴"), history);
	root.replaceChildren(
		help,
		previewForm,
		conditions,
		result,
		booking,
		historyBox,
		settleForm,
		status,
		seal,
	);
	function invalidate() {
		current = null;
		result.replaceChildren();
		booking.hidden = true;
		seal.hidden = true;
	}
	function selection() {
		return { loan: loan.value, from: from.value, until: until.value };
	}
	function refresh() {
		const l = getLedger(),
			choice = loan.value || initial.loan,
			prior = accrual.value;
		const loans = report(l, day, "pool-loans").rows;
		loan.replaceChildren(
			...loans.map(
				([id, kind, party, ref]) =>
					new Option(
						[id, kind === "pool-lend" ? "貸付" : "借入", party, ref].join("　"),
						id,
					),
			),
		);
		if (loans.some((r) => r[0] === choice)) loan.value = choice;
		previewButton.disabled = !loan.value;
		rateForm.querySelector("button").disabled = !loan.value;
		help.textContent = day + " 現在　";
		if (loan.value)
			help.append(
				"各日の返済後元本に契約年利を適用します。",
				termLink("Actual/365 Fixed", "act-365-fixed"),
				" で計算し、合計後に円未満を四捨五入して",
				termLink("未収・未払利息", "accrued-interest"),
				"を計上します。",
			);
		else
			help.append(
				"この会社に貸借伝票がありません。貸手は POOL-LEND、借手は POOL-BORROW で原振替を記帳してください。",
			);
		rates.replaceChildren();
		const rs = interestRegister(l, day, "pool-rates").filter(
			(r) => r.loan === loan.value,
		);
		if (rs.length)
			drawGrid(
				{
					columns: ["条件伝票", "適用開始日", "年率（bp）"],
					rows: rs.map((r) => [r.doc, r.effective, r.rate_bp]),
				},
				rates,
			);
		else rates.append(element("p", "この貸借の利率条件は未登録です。"));
		posted = interestRegister(l, day, "pool-interest").filter(
			(r) => r.loan === loan.value,
		);
		const opened = new Set(
			[...history.querySelectorAll("details[open]")].map((d) => d.dataset.doc),
		);
		history.replaceChildren();
		if (posted.length)
			drawGrid(
				{
					columns: ["利息伝票", "通知参照", "計上額", "決済額", "未決済"],
					rows: posted.map((r) => [
						r.doc,
						r.notice,
						r.interest_JPY,
						r.settled_JPY,
						r.outstanding_interest_JPY,
					]),
				},
				history,
			);
		else history.append(element("p", "この貸借の利息計上は0件です。"));
		for (const row of posted) {
			const detail = interestEvidence(getLedger, day, row);
			detail.dataset.doc = row.doc;
			detail.open = opened.has(row.doc);
			history.append(detail);
		}
		const unpaid = posted.filter(
			(r) => BigInt(r.outstanding_interest_JPY) > 0n,
		);
		accrual.replaceChildren(
			...unpaid.map(
				(r) =>
					new Option(
						r.doc + "　" + r.notice + "　" + r.outstanding_interest_JPY + "円",
						r.doc,
					),
			),
		);
		if (unpaid.some((r) => r.doc === prior)) accrual.value = prior;
		settleForm.hidden =
			!unpaid.length ||
			(initial.action &&
				!["pool-interest-pay", "pool-interest-receive"].includes(
					initial.action,
				));
		accrual.onchange = () => {
			lastSuggested =
				unpaid.find((r) => r.doc === accrual.value)?.outstanding_interest_JPY ||
				"";
			amount.value = lastSuggested;
		};
		if (
			accrual.value !== prior ||
			!amount.value ||
			amount.value === lastSuggested
		)
			accrual.onchange();
		if (current) {
			try {
				const next = interestQuote(l, day, loan.value, from.value, until.value);
				if (JSON.stringify(next) !== JSON.stringify(current)) throw Error();
				showBooking();
			} catch {
				invalidate();
				status.textContent =
					"貸借または利率が変わりました。もう一度試算してください。";
			}
		}
	}
	async function bookAction(kind, args, checked) {
		pending = true;
		root.setAttribute("aria-busy", "true");
		seal.hidden = true;
		try {
			const id = await apply(kind, args, day, checked);
			if (!id || !root.isConnected) return;
			invalidate();
			refresh();
			status.textContent =
				id +
				"　" +
				(kind === "pool-rate"
					? "利率条件を登録しました。"
					: kind === "pool-interest"
						? "利息を計上しました。元本と預金の増減は0円です。"
						: "預金と未決済利息を振り替えました。");
			if (kind === "pool-rate") playDeskSound("confirmed");
			else receiptEffect("posted", seal);
		} finally {
			pending = false;
			root.setAttribute("aria-busy", "false");
		}
	}
	submitForm(previewForm, () => {
		invalidate();
		status.textContent = "";
		current = interestQuote(
			getLedger(),
			day,
			loan.value,
			from.value,
			until.value,
		);
		remember?.(selection());
		result.append(
			element(
				"h3",
				(current.side === "receivable" ? "受取利息　" : "支払利息　") +
					displayYen(current.amount),
			),
		);
		const breakdown = element("div", "");
		breakdown.className = "grid-scroll interest-breakdown";
		breakdown.tabIndex = 0;
		breakdown.setAttribute("role", "region");
		breakdown.setAttribute("aria-label", "利息計算の区間別明細");
		const grid = interestGrid(current);
		drawGrid(grid, breakdown);
		for (const row of breakdown.querySelector("tbody").rows)
			for (const cell of row.cells)
				cell.dataset.label = grid.columns[cell.cellIndex];
		result.append(breakdown);
		result.append(
			element(
				"p",
				"合計 " +
					BigInt(current.numerator).toLocaleString("ja-JP") +
					" ÷ " +
					BigInt(current.denominator).toLocaleString("ja-JP") +
					"　→　" +
					displayYen(current.amount),
			),
		);
		showBooking();
		submit.textContent =
			current.side === "receivable" ? "未収利息を計上" : "未払利息を計上";
		if (!booking.hidden) notice.focus();
		else if (initial.action === "verify")
			$("cmd").focus({ preventScroll: true });
	});
	submitForm(booking, async () => {
		must(current, "もう一度試算してください。");
		const expected = JSON.stringify(current),
			scope = selection();
		await bookAction(
			"pool-interest",
			[scope.loan, notice.value.trim(), scope.from, scope.until],
			(ledger) => {
				const updated = interestQuote(
					ledger,
					day,
					scope.loan,
					scope.from,
					scope.until,
				);
				must(
					JSON.stringify(updated) === expected,
					"試算後に条件が変わりました。もう一度試算してください。",
				);
			},
		);
	});
	submitForm(rateForm, () =>
		bookAction("pool-rate", [loan.value, effective.value, rate.value.trim()]),
	);
	submitForm(settleForm, () => {
		const selected = interestRegister(getLedger(), day, "pool-interest").find(
			(r) => r.doc === accrual.value,
		);
		must(selected, "未決済の利息伝票を選んでください。");
		return bookAction(
			selected.side === "receivable"
				? "pool-interest-receive"
				: "pool-interest-pay",
			[accrual.value, bankRef.value.trim(), amount.value.trim()],
		);
	});
	loan.onchange = () => {
		invalidate();
		refresh();
		remember?.(selection());
	};
	from.oninput = until.oninput = () => {
		invalidate();
		remember?.(selection());
	};
	root.refreshInterest = (newDay) => {
		if (newDay && newDay !== day) {
			day = newDay;
			invalidate();
		}
		refresh();
	};
	invalidate();
	refresh();
}

function interestCourseDesk(scope) {
	const pane = element("section", "");
	pane.id = "interest-lesson";
	const entity = scope.company === "HQ" ? "親会社 H001" : "工場 L001";
	$("screen").replaceChildren(element("h3", entity + "　会社間利息"), pane);
	interestDesk(
		pane,
		() => (scope.company === "HQ" ? peer : db),
		{
			day: scope.day,
			loan: scope.company === "HQ" ? "H-52" : "L-80",
			from: "2026-08-01",
			until: "2026-09-01",
			action: scope.action || "inquire",
		},
		async (kind, args) => {
			await submit([scope.company, kind, ...args].join(" "));
			return null;
		},
	);
}
function poolInterestSteps() {
	const plant = "PLANT",
		hq = "HQ",
		aug = "2026-08-31",
		sep1 = "2026-09-01",
		sep2 = "2026-09-02";
	function entry(company, day, id, operation, brief, desk = false) {
		const bits = operation.split(" ");
		const task = step(
			id + "　" + (company === hq ? "親会社" : "工場"),
			brief,
			company + " " + bits[0] + " …",
			"通知 INT-0831 は原振替 SW-801 に係る。貸手の元伝票は L-80、借手は H-52。8月1日から9月1日未満、円未満は合計後に四捨五入する。",
			(raw) => {
				must(
					canon(raw) === canon(company + " " + operation),
					"会社・参照伝票・金額・対象期間を証憑と照合してください。",
				);
				return {
					company,
					event: [day, id, operation].join(" "),
					showDoc: id,
					message: brief,
				};
			},
		);
		if (desk) task.interestDesk = { company, day, action: bits[0] };
		return task;
	}
	return [
		{
			...step(
				"工場の利息通知を検算する",
				"親から届いた8月分の試算は372円。元本100,000円を8月1日に貸し付け、3日に40,000円を回収した。年率は8月1日から365 bp、4日から730 bp。台帳で正しい円額を求める。",
				"正しい利息（円）",
				"元本と利率のどちらかが変わるたびに区間を分ける。開始日を含み、終了日は含まない。",
				(raw, env) => {
					const q = interestQuote(
						env.db,
						aug,
						"L-80",
						"2026-08-01",
						"2026-09-01",
					);
					must(
						raw.trim() === String(q.amount),
						"各区間の返済後元本・日数・年率を照合してください。",
					);
					return {
						message:
							"通知の試算は10円過大。双方で362円に訂正することを確認しました。",
						grid: interestGrid(q),
					};
				},
			),
			interestDesk: { company: plant, day: aug, action: "verify" },
		},
		entry(
			plant,
			aug,
			"PI-831",
			"pool-interest L-80 INT-0831 2026-08-01 2026-09-01",
			"工場は8月31日に未収利息を計上する。通知参照 INT-0831。預金はまだ動いていない。",
			true,
		),
		entry(
			hq,
			aug,
			"HI-831",
			"pool-interest H-52 INT-0831 2026-08-01 2026-09-01",
			"同じ通知を受けた親会社の帳簿で、8月の支払利息と未払利息を計上する。",
			true,
		),
		entry(
			hq,
			sep1,
			"DEBIT-01",
			"bank-line IX-902 OUT 362",
			"9月1日の親会社の銀行明細には IX-902 の出金362円がある。OUT で記録する。",
		),
		entry(
			hq,
			sep1,
			"INT-OUT",
			"pool-interest-pay HI-831 IX-902 362",
			"親会社が利息を支払った。利息伝票 HI-831 と銀行参照 IX-902 を指定する。",
			true,
		),
		entry(
			hq,
			sep1,
			"MATCH-H",
			"reconcile DEBIT-01 INT-OUT",
			"銀行明細 DEBIT-01 と親会社の支払伝票 INT-OUT を照合する。",
		),
		step(
			"着金前日の引継ぎ",
			"9月1日終了時点。工場の未収利息と親会社の未払利息をこの順に答える。",
			"工場の未収額 親の未払額",
			"各社の利息台帳を ZPOOL_INT PLANT または ZPOOL_INT HQ で調べる。",
			(raw, env) => {
				const left = interestRegister(env.db, sep1, "pool-interest")[0],
					right = interestRegister(env.peer, sep1, "pool-interest")[0];
				must(
					canon(raw) ===
						left.outstanding_interest_JPY +
							" " +
							right.outstanding_interest_JPY,
					"送金日と着金日は一日違います。",
				);
				return {
					message:
						"工場362円、親会社0円。親会社の送金だけでは工場の着金を確認できません。",
				};
			},
		),
		entry(
			plant,
			sep2,
			"CREDIT-02",
			"bank-line IX-902 IN 362",
			"9月2日、工場口座の明細に IX-902 の入金362円が届いた。IN で記録する。",
		),
		entry(
			plant,
			sep2,
			"INT-IN",
			"pool-interest-receive PI-831 IX-902 362",
			"工場では未収利息 PI-831 を預金に振り替える。銀行参照は IX-902。",
			true,
		),
		entry(
			plant,
			sep2,
			"MATCH-L",
			"reconcile CREDIT-02 INT-IN",
			"工場の銀行明細 CREDIT-02 と入金伝票 INT-IN を照合する。",
		),
		step(
			"元本と利息を別々に照合する",
			"9月2日の親子間で残る貸付元本、未決済利息、両社の未照合銀行明細件数を順に報告する。",
			"元本 未決済利息 未照合件数",
			"元本は pool-loans、利息は pool-interest、銀行は bank で照会する。",
			(raw, env) => {
				const verdict = [env.db, env.peer].map((l) => [
					report(l, sep2, "pool-loans").rows[0][6],
					interestRegister(l, sep2, "pool-interest")[0]
						.outstanding_interest_JPY,
					report(l, sep2, "bank").rows.length,
				]);
				const [factory, parent] = verdict;
				const balances = factory.slice(0, 2);
				const unmatched = factory[2] + parent[2];
				must(
					eq(balances, parent.slice(0, 2)) &&
						canon(raw) === [...balances, unmatched].join(" "),
					"残元本、未決済利息、銀行未照合の順に確認してください。",
				);
				return {
					message:
						"預金・貸付元本・利息を照合できました。両社の利息決済後も元本60,000円は残ります。",
				};
			},
		),
	];
}
