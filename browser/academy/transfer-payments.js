// Cross-company status is derived from the same committed event as the payer's journal.
function transferRunIndex(books) {
	const index = new Map();
	for (const [payer, events] of Object.entries(books)) {
		for (const line of events) {
			if (!line.includes(" F111 ")) continue;
			const ev = splitEvent(line);
			if (
				!["pool-lend", "pool-repay"].includes(ev.verb) ||
				ev.args.length !== 9 ||
				ev.args[3] !== "F111"
			)
				continue;
			const [
				principal,
				ref,
				amount,
				,
				request,
				releaseDay,
				dueDay,
				run,
				receiver,
			] = ev.args;
			index.set(payer + " " + request, {
				payer,
				principal,
				ref,
				amount,
				request,
				releaseDay,
				dueDay,
				run,
				receiver,
				doc: ev.id,
				day: ev.date,
				verb: ev.verb,
			});
		}
	}
	return index;
}
function paymentForRequest(index, row, release) {
	const p = index.get(row.payer + " " + row.id);
	return p &&
		release &&
		p.ref === row.ref &&
		p.amount === row.amount &&
		p.releaseDay === release.day &&
		p.dueDay === row.day &&
		p.receiver === row.receiver
		? p
		: null;
}
async function readTransferRuns(requested) {
	const books = companyStore
		? await accessCompanyBooks(Object.keys(companies))
		: temporaryEvents;
	const runs = transferRunIndex(books || {});
	if (requested)
		for (const run of runs.values()) {
			if (run.request !== requested) continue;
			const ledger = companyLedger(run.payer, books[run.payer]);
			try {
				run.journal = journalEntry(ledger, run.doc, run.day);
			} finally {
				ledger.free();
			}
		}
	return runs;
}
function showTransferPayments(target, requested) {
	const panel = element("section", "");
	panel.className = "transfer-payments";
	target.replaceChildren(panel);
	const payer = companyCode;
	practiceState.transferPaymentId = requested;
	savePractice();
	const title = element("h3", "F111　支払依頼の支払実行");
	const intro = element(
		"p",
		"支払担当として一件の依頼を実行します。ここで立つ仕訳の貸方は出金仮勘定です。銀行から引落通知が届いたら、その明細を使って預金を記帳します。",
	);
	const body = element("div", ""),
		notice = element("p", "");
	notice.setAttribute("role", "status");
	panel.append(title, intro, body, notice);
	let revision = 0;
	async function refresh() {
		const version = ++revision;
		try {
			const [requests, releases, runs] = await Promise.all([
				deskRegister(transferRegisterKey),
				deskRegister(transferReleaseKey),
				readTransferRuns(requested),
			]);
			if (!panel.isConnected || version !== revision) return;
			body.replaceChildren();
			if (!requested) {
				const mine = requests.filter((r) => r.payer === payer);
				body.append(
					element("h4", payer + " の支払依頼　" + mine.length + " 件"),
				);
				for (const row of [...mine].reverse()) {
					const release = releases.find((r) => r.request === row.id);
					const payment = paymentForRequest(runs, row, release);
					addButton(
						body,
						[
							row.id,
							row.ref,
							displayYen(row.amount),
							payment ? "Cleared" : release ? "Released" : "Created",
						].join("　"),
						() => runCompany("F111 " + row.id),
					);
				}
				addButton(body, "F0691 で支払依頼を開く", () => runCompany("F0691"));
				return;
			}
			const row = requests.find((r) => r.id === requested);
			must(row, "支払依頼 " + requested + " を確認してください。");
			const release = releases.find((r) => r.request === row.id);
			const payment = paymentForRequest(runs, row, release);
			body.append(
				element("h4", row.id + "　" + row.ref),
				element(
					"p",
					row.payer +
						" → " +
						row.receiver +
						"　" +
						displayYen(row.amount) +
						"　振替予定日 " +
						row.day,
				),
			);
			addButton(body, "F0691 で依頼履歴を照会", () =>
				runCompany("F0691 " + row.id),
			);
			if (payment)
				body.append(
					element(
						"p",
						[
							"Cleared　依頼消込済み",
							"支払日 " + payment.day,
							"実行ID " + payment.run,
							"消込伝票 " +
								payment.journal.header.number +
								" ／ 受付ID " +
								payment.doc,
						].join("　"),
					),
				);
			if (payment) {
				const details = element("details", "");
				details.append(element("summary", "消込伝票の仕訳を読む"));
				drawJournalEntry(details, payment.journal);
				body.append(details);
			}
			if (payer !== row.payer) {
				body.append(
					element("p", "支払と引落記帳は " + row.payer + " の端末で行います。"),
				);
				return;
			}
			if (!release) {
				body.append(
					element(
						"p",
						"Created　F0691 で依頼をリリースしてから実行してください。",
					),
				);
				return;
			}
			if (!payment) {
				paymentForm(row, release);
				return;
			}
			const debit = gridRows(
				sql(
					practiceLedger,
					"SELECT d.doc, d.statement_item, b.bank_ref, j.day FROM transfer_debits d JOIN documents j ON j.id=d.doc JOIN bank_lines b ON b.doc=d.statement_item WHERE d.payment='" +
						payment.doc.replaceAll("'", "''") +
						"'",
				),
			)[0];
			if (debit) {
				body.append(
					element(
						"p",
						"銀行引落記帳済み　" + debit.bank_ref + " ／ 記帳伝票 " + debit.doc,
					),
				);
				addButton(body, "F1520 で銀行照合を開く", () =>
					runCompany(
						[
							"F1520",
							[workDate(), debit.day].sort().at(-1),
							debit.statement_item,
						].join(" "),
					),
				);
			} else debitForm(payment, row);
		} catch (e) {
			if (panel.isConnected && version === revision)
				notice.textContent = e.message || String(e);
		}
	}
	function input(form, label, value = "") {
		const field = element("input", "");
		field.value = value;
		field.required = true;
		field.autocomplete = "off";
		field.setAttribute("aria-label", label);
		form.append(glossaryField(label, field));
		return field;
	}
	function writer(form, label, build) {
		const btn = element("button", label);
		btn.type = "submit";
		form.append(btn);
		body.append(form);
		form.onsubmit = async (e) => {
			e.preventDefault();
			if (btn.disabled || companyPosting || !panel.isConnected) return;
			btn.disabled = true;
			try {
				const result = await postCompany(build);
				if (!result || !panel.isConnected) return;
				notice.textContent =
					(result.existing ? "受付済み　" : "記帳しました　") +
					splitEvent(result.line).id;
				if (!result.existing) receiptEffect("posted", $("company-receipt"));
				await refresh();
				if (panel.isConnected) {
					notice.tabIndex = -1;
					notice.focus();
				}
			} catch (err) {
				if (panel.isConnected) notice.textContent = err.message || String(err);
			} finally {
				btn.disabled = false;
			}
		};
	}
	function paymentForm(row, release) {
		if (BigInt(row.amount) > 1000000000n) {
			body.append(
				element(
					"p",
					"この教材で記帳できる金額は一件につき10億円までです。この依頼はリリース済みのままです。",
				),
			);
			return;
		}
		const form = element("form", "");
		form.className = "guide-entry";
		const day = input(form, "支払日", workDate()),
			run = input(form, "実行ID", "R" + row.id.slice(3));
		const source = element("select", "");
		source.required = true;
		source.setAttribute("aria-label", "振替の内訳");
		source.add(new Option("内訳を選択", ""));
		source.add(new Option("受取会社への新規貸付", "lend"));
		for (const loan of reportRows(practiceLedger, "9999-12-31", "pool-loans")) {
			if (
				loan.original_action === "pool-borrow" &&
				loan.counterparty === row.receiver &&
				BigInt(loan.outstanding_principal_JPY) > 0n
			)
				source.add(
					new Option(
						"借入 " +
							loan.loan +
							" の元本返済（残高 " +
							displayYen(loan.outstanding_principal_JPY) +
							"）",
						"repay " + loan.loan,
					),
				);
		}
		form.append(glossaryField("振替の内訳", source));
		writer(form, "支払を実行して依頼を消し込む", (events) => {
			const date = day.value.trim(),
				runId = canon(run.value);
			must(
				calendarDate(date) && date >= release.day && date >= row.day,
				"支払日はリリース日と振替予定日以降を指定してください。",
			);
			must(
				/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(runId),
				"実行IDは32文字以内の英数字・ドット・ハイフン・下線で入力してください。",
			);
			const loan = source.value.split(" ");
			must(
				source.value === "lend" || (loan[0] === "repay" && loan[1]),
				"振替の内訳を選択してください。",
			);
			const verb = source.value === "lend" ? "pool-lend" : "pool-repay",
				principal = loan[1] || row.receiver;
			const existing = paymentForRequest(
				transferRunIndex({ [payer]: events }),
				row,
				release,
			);
			if (existing)
				must(
					existing.run === runId &&
						existing.day === date &&
						existing.verb === verb &&
						existing.principal === principal,
					"この依頼は別の実行で消込済みです。",
				);
			return [
				date,
				existing?.doc || nextCompanyId(events),
				verb,
				principal,
				row.ref,
				row.amount,
				"F111",
				row.id,
				release.day,
				row.day,
				runId,
				row.receiver,
			].join(" ");
		});
	}
	function debitForm(payment, row) {
		const form = element("form", "");
		form.className = "guide-entry";
		const day = input(form, "銀行引落記帳日", workDate());
		const item = element("select", "");
		item.required = true;
		item.setAttribute("aria-label", "支払口座の出金明細");
		const evidence = element("p", "");
		function listItems() {
			const previous = item.value,
				asOf = day.value.trim();
			item.replaceChildren(new Option("明細を選択", ""));
			evidence.textContent = "";
			if (!calendarDate(asOf) || asOf < payment.day) return;
			for (const statement of groupBankStatements(
				report(practiceLedger, asOf, "bank-files"),
			)) {
				for (const entry of statement.items.filter(
					(i) => BigInt(i.signed_JPY) < 0n && i.booking_day >= payment.day,
				)) {
					item.add(
						new Option(
							[
								entry.booking_day,
								entry.bank_ref,
								...entry.transactionIds,
								displayYen(entry.signed_JPY),
							].join("　"),
							entry.item,
						),
					);
				}
			}
			const checked = readCashPosition(practiceLedger, asOf).payments.find(
				(p) => p.payment === payment.doc,
			);
			if (checked?.confirmation) {
				item.value = checked.statement_item;
				evidence.textContent =
					"資金照合 " +
					checked.confirmation +
					" で確認した明細を選択しました。引落を記帳する前に参照を確かめてください。";
			} else if ([...item.options].some((o) => o.value === previous))
				item.value = previous;
		}
		listItems();
		day.addEventListener("input", listItems);
		form.append(evidence);
		body.append(
			element(
				"p",
				"支払時は 2185 出金仮勘定に計上しました。支払口座の明細で指図参照 " +
					row.ref +
					" と金額・向きを確かめてください。",
			),
		);
		addButton(body, "FF_5 で銀行明細を取り込む", () => runCompany("FF_5"));
		form.append(glossaryField("支払口座の出金明細", item));
		writer(form, "引落を預金に記帳", (events, ledger) => {
			must(
				calendarDate(day.value.trim()) && item.value,
				"記帳日と銀行明細を選択してください。",
			);
			const prior = gridRows(
				sql(
					ledger,
					"SELECT d.doc, d.statement_item, j.day FROM transfer_debits d JOIN documents j ON j.id=d.doc WHERE d.payment='" +
						payment.doc.replaceAll("'", "''") +
						"'",
				),
			)[0];
			if (prior)
				must(
					prior.statement_item === item.value && prior.day === day.value.trim(),
					"この支払の引落は記帳済みです。記帳元の明細と日付を確認してください。",
				);
			return [
				day.value.trim(),
				prior?.doc || nextCompanyId(events),
				"transfer-debit",
				payment.doc,
				item.value,
			].join(" ");
		});
	}
	target.refreshTransferRequests = refresh;
	return refresh();
}

function treasuryPaymentSteps() {
	const instruction =
		"PR-000001 ／ TOP-1101 ／ 親会社 H001 から工場 L001 への新規貸付 35,000円。依頼は 2026-10-30 にリリース、振替予定日は 2026-11-01。";
	const [importPayer, , importReceiver, traceBoth] = transferEvidenceSteps();
	// The import routines return replayable events for the same two company books.
	importPayer.example = "HQ IMPORT transfer-H001.xml";
	importReceiver.example = "PLANT IMPORT transfer-L001.xml";
	traceBoth.example = "HDB-01 LCR-01";
	return [
		step(
			"リリースされた依頼を実行する",
			instruction + " 予定日に実行ID NOV01 で支払う。",
			"F111 依頼番号 支払日 実行ID",
			"F111 に依頼番号、実行日、実行IDを入力する。支払会社で借方を会社間貸付金、貸方を出金仮勘定とする。",
			(raw) => {
				const [code, request, day, run, ...extra] = tokens(canon(raw));
				must(
					code === "F111" &&
						request === "PR-000001" &&
						day === "2026-11-01" &&
						run === "NOV01" &&
						!extra.length,
					"依頼番号・振替予定日・実行IDを確認してください。",
				);
				return {
					company: "HQ",
					event: [
						day,
						"PAY-1",
						"pool-lend",
						"L001",
						"TOP-1101",
						"35000",
						"F111",
						request,
						"2026-10-30",
						day,
						run,
						"L001",
					].join(" "),
					showDoc: "PAY-1",
					message:
						"Cleared　支払会社で依頼を消し込みました。貸借二行を確認してください。",
				};
			},
			"F111 PR-000001 2026-11-01 NOV01",
		),
		exact(
			"経理からの問い合わせに答える",
			"親会社の支払実行で、親会社の預金（1000）と工場の預金（1000）はそれぞれ何円動きましたか。順に二つの数字を入力してください。",
			"親会社の預金増減 工場の預金増減",
			"0 0",
			"親会社で増えたのは貸付金と出金仮勘定。引落の転記はまだなく、工場の帳簿にも仕訳がありません。",
		),
		importPayer,
		step(
			"銀行引落を記帳する",
			"支払口座の通知には同額の出金が二行ある。PAY-1 の指図 TOP-1101 に対応する銀行参照を選び、引落を預金に記帳する。",
			"DEBIT 支払伝票 銀行参照",
			"銀行の参照 HDB-01 と HDB-02 を、銀行が転送した EndToEndId で区別する。",
			(raw, env) => {
				const [code, doc, ref, ...extra] = tokens(canon(raw));
				must(
					code === "DEBIT" && doc === "PAY-1" && ref && !extra.length,
					"DEBIT 支払伝票 銀行参照の順で入力してください。",
				);
				const entry = groupBankStatements(
					report(env.peer, "2026-11-01", "bank-files"),
				)
					.flatMap((s) => s.items)
					.find((i) => i.bank_ref === ref);
				must(entry, "銀行明細から参照を選んでください。");
				return {
					company: "HQ",
					event: "2026-11-01 BANK-1 transfer-debit PAY-1 " + entry.item,
					showDoc: "BANK-1",
					message:
						"銀行引落を記帳しました。出金仮勘定が消え、預金が減りました。",
				};
			},
			"DEBIT PAY-1 HDB-01",
		),
		step(
			"銀行明細と帳簿を照合する",
			"預金を記帳した伝票 BANK-1 を、通知 HDB-01 の行と結びつける。",
			"MATCH 銀行参照 記帳伝票",
			"支払時に作った PAY-1 は出金仮勘定の伝票。預金を動かした BANK-1 を選びます。",
			(raw, env) => {
				must(
					canon(raw) === "MATCH HDB-01 BANK-1",
					"銀行引落の伝票を選んでください。",
				);
				const id = sql(
					env.peer,
					"SELECT statement_item FROM transfer_debits WHERE doc='BANK-1'",
				).rows[0][0];
				return {
					company: "HQ",
					event: "2026-11-01 MATCH-1 reconcile " + id + " BANK-1",
					message:
						"照合済み　HDB-01 ／ BANK-1。照合による預金の増減は0円です。",
				};
			},
			"MATCH HDB-01 BANK-1",
		),
		importReceiver,
		traceBoth,
	];
}
