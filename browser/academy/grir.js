function grirDesk(root, getLedger, initial, post, remember) {
	const show = initial.mode === "MR11SHOW";
	let day = initial.day,
		busy = false,
		preview = null,
		scope = initial.selected || "",
		signature = "";
	const title = element("h3", ""),
		choose = element("select", ""),
		receipts = element("div", ""),
		history = element("div", ""),
		message = element("p", ""),
		seal = element("span", "");
	const chooser = element("div", "");
	chooser.className = "partner-filter grir-fields";
	chooser.append(
		glossaryField(
			show ? "整備伝票" : "発注番号",
			choose,
			show ? "account-maintenance-document" : "purchase-order",
		),
	);
	message.setAttribute("role", "status");
	seal.className = "bank-work-seal";
	seal.hidden = true;
	const confirmation = element("form", ""),
		ref = element("input", ""),
		answer = element("button", "追加請求なしの回答を記録");
	const action = element("form", ""),
		source = element("select", ""),
		reason = element("input", "");
	const simulate = element("button", "仕訳を試算"),
		commit = element("button", show ? "整備を取り消す" : "GR/IR 差額を転記");
	const journal = element("div", "");
	commit.type = "button";
	commit.hidden = true;
	confirmation.className = action.className = "partner-filter grir-fields";
	ref.required = true;
	ref.maxLength = 64;
	reason.required = show;
	reason.maxLength = 64;
	confirmation.append(glossaryField("仕入先の回答参照", ref), answer);
	if (show) action.append(glossaryField("取消根拠の参照", reason));
	else action.append(glossaryField("確認伝票", source));
	action.append(simulate, commit);
	const intro = element("p", "");
	intro.append(
		termLink("GR/IR 勘定", "gr-ir-clearing-account"),
		"　標準価格の在庫品。入庫数・請求済数量・整備済数量を発注ごとに照合します。",
	);
	root.replaceChildren(
		title,
		intro,
		chooser,
		receipts,
		history,
		confirmation,
		action,
		journal,
		message,
		seal,
	);
	const identifier = (value) => {
		const text = value.trim();
		must(
			/^[A-Za-z0-9._-]{1,64}$/.test(text),
			"参照は半角英数字・ピリオド・ハイフン・下線で入力してください。",
		);
		return text;
	};
	function invalidate() {
		preview = null;
		journal.replaceChildren();
		commit.hidden = true;
		seal.hidden = true;
	}
	function data(ledger, asOf = day) {
		const positions = reportRows(ledger, asOf, "grir-position");
		const register = reportRows(ledger, asOf, "grir-maintenance");
		return { positions, register };
	}
	function scopeData(all) {
		const document =
			show && scope
				? all.register.find((r) => r.maintenance === scope)
				: undefined;
		const po = show
			? document?.po
			: all.positions.find((r) => r.po === scope)?.po;
		return {
			po,
			document,
			rows: all.positions.filter((r) => r.po === po),
			records: all.register.filter((r) => r.po === po),
		};
	}
	function refresh(newDay, selectedByUser = false) {
		const prior = signature;
		if (newDay && day !== newDay) {
			day = newDay;
			invalidate();
		}
		const all = data(getLedger());
		const options = show
			? all.register
					.filter((r) => r.maintenance)
					.map((r) => [
						r.maintenance,
						r.maintenance + "　" + r.po + "　" + r.status,
					])
			: [
					...new Map(
						all.positions.map((r) => [r.po, r.po + "　" + r.vendor]),
					).entries(),
				];
		choose.replaceChildren(
			...options.map(([id, label]) => new Option(label, id)),
		);
		if (!scope) scope = choose.value;
		const missing = scope && !options.some(([id]) => id === scope);
		if (missing) {
			const placeholder = new Option(scope + "　この基準日の対象外", "");
			placeholder.disabled = true;
			choose.prepend(placeholder);
		}
		choose.value = missing ? "" : scope;
		const { po, document, rows, records } = scopeData(all);
		signature = JSON.stringify([day, scope, rows, records]);
		if (prior && prior !== signature) {
			invalidate();
			ref.value = "";
			reason.value = "";
			message.textContent = selectedByUser
				? ""
				: "対象または履歴が変わりました。基準日・発注・参照を照合してください。";
		}
		title.textContent =
			day + " 現在　" + (po ? po + "　" + rows[0].vendor : "対象0件");
		receipts.replaceChildren();
		history.replaceChildren();
		const outstanding = rows.reduce(
			(sum, r) => sum + BigInt(r.pending_invoice_JPY),
			0n,
		);
		if (po) {
			receipts.append(
				element("h4", "追加請求待ち　" + displayYen(outstanding)),
			);
			for (const r of rows) {
				const item = element("article", "");
				item.className = "grir-receipt";
				item.append(
					element("strong", r.receipt + "　" + r.sku),
					element(
						"p",
						"入庫 " +
							r.received +
							"　請求済 " +
							r.invoiced +
							"　整備済 " +
							r.maintained,
					),
					element(
						"p",
						"未処理 " +
							r.outstanding +
							" × " +
							displayYen(r.order_unit_JPY) +
							" ＝ " +
							displayYen(r.pending_invoice_JPY),
					),
				);
				receipts.append(item);
			}
		} else
			receipts.append(
				element(
					"p",
					missing
						? scope + " はこの基準日で照会できません。"
						: show
							? "この基準日までの整備伝票は0件です。"
							: "入庫のある発注は0件です。",
				),
			);
		if (!options.length && !initial.action) {
			const demo = element("a", "教材の発注2件で操作を練習する");
			demo.href = "?station=grir-desk";
			demo.target = "_blank";
			demo.rel = "noopener";
			receipts.append(demo);
		}
		const displayed = show && document ? [document] : records;
		for (const r of displayed) {
			const h = element("article", "");
			h.className = "grir-record";
			const state = {
				Confirmed: "確認済み",
				Outdated: "確認後に履歴が変更",
				Posted: "転記済み",
				Cancelled: "取消済み",
			}[r.status];
			h.append(
				element("strong", r.confirmation + "　" + state),
				element(
					"p",
					r.confirmed_on +
						"　回答 " +
						r.supplier_reference +
						"　" +
						r.confirmed_quantity +
						"点・" +
						displayYen(r.confirmed_JPY),
				),
			);
			for (const [id, label] of [
				[r.maintenance, "整備仕訳"],
				[r.cancellation, "取消仕訳"],
			]) {
				if (!id) continue;
				const detail = element("details", ""),
					body = element("div", "");
				detail.append(element("summary", label + "　" + id), body);
				detail.ontoggle = () => {
					if (detail.open && detail.isConnected && !body.childElementCount)
						drawJournalEntry(body, journalEntry(getLedger(), id, day));
				};
				h.append(detail);
			}
			if (r.reason) h.append(element("p", "取消根拠　" + r.reason));
			history.append(h);
		}
		const valid = records.filter((r) => r.status === "Confirmed");
		const chosen = source.value;
		source.replaceChildren(
			...valid.map(
				(r) =>
					new Option(
						r.confirmation + "　" + r.supplier_reference,
						r.confirmation,
					),
			),
		);
		if (valid.some((r) => r.confirmation === chosen)) source.value = chosen;
		confirmation.hidden =
			show ||
			!po ||
			outstanding <= 0n ||
			(initial.action && initial.action !== "grir-confirm");
		action.hidden =
			(show ? document?.status !== "Posted" : !valid.length) ||
			(initial.action &&
				initial.action !== (show ? "grir-cancel" : "grir-maintain"));
	}
	function operation() {
		return show
			? ["grir-cancel", scope, identifier(reason.value)]
			: ["grir-maintain", source.value];
	}
	function tryEntry(ledger, workDay, id, args) {
		return JSON.parse(
			ledger.change("/api/simulate", JSON.stringify([workDay, id, ...args])),
		);
	}
	async function apply(args, checked) {
		if (busy) return;
		busy = true;
		root.setAttribute("aria-busy", "true");
		seal.hidden = true;
		try {
			const id = await post(day, args, checked);
			if (!id || !root.isConnected) return;
			invalidate();
			refresh();
			message.textContent =
				id +
				"　" +
				{
					"grir-confirm": "回答を記録しました。仕訳は0行です。",
					"grir-maintain": "GR/IR の差額を転記しました。",
					"grir-cancel":
						"整備仕訳を取り消しました。入庫別の未処理数量を照合してください。",
				}[args[0]];
			if (args[0] === "grir-confirm") playDeskSound("confirmed");
			else receiptEffect("posted", seal);
		} catch (err) {
			message.textContent = err.message || String(err);
		} finally {
			busy = false;
			root.setAttribute("aria-busy", "false");
		}
	}
	confirmation.onsubmit = (e) => {
		e.preventDefault();
		try {
			const po = scope,
				expected = signature,
				reference = identifier(ref.value),
				at = day;
			void apply(["grir-confirm", po, reference], (ledger) => {
				const all = data(ledger, at);
				must(
					JSON.stringify([
						at,
						po,
						all.positions.filter((r) => r.po === po),
						all.register.filter((r) => r.po === po),
					]) === expected,
					"入庫・請求・確認の履歴が変わりました。仕入先の回答を照合してください。",
				);
			});
		} catch (err) {
			message.textContent = err.message || String(err);
		}
	};
	action.onsubmit = (e) => {
		e.preventDefault();
		invalidate();
		try {
			const args = operation(),
				id = "MR11-" + handbookId();
			const p = tryEntry(getLedger(), day, id, args);
			preview = { args, id, day, entries: p.entries };
			journal.append(element("h4", "仕訳の試算　JPY"));
			for (const row of p.entries.rows) {
				const signed = BigInt(
					row[p.entries.columns.indexOf("debit_minus_credit")],
				);
				journal.append(
					element(
						"p",
						(signed > 0n ? "借方" : "貸方") +
							"　" +
							row[p.entries.columns.indexOf("account")] +
							"　" +
							row[p.entries.columns.indexOf("name")] +
							"　" +
							displayYen(signed < 0n ? -signed : signed),
					),
				);
			}
			message.textContent = "試算済み。入庫数量と買掛金の増減は0です。";
			commit.hidden = false;
			commit.focus();
		} catch (err) {
			message.textContent = err.message || String(err);
		}
	};
	commit.onclick = async () => {
		if (!preview) return;
		const saved = preview;
		await apply(saved.args, (ledger) => {
			must(
				day === saved.day && eq(operation(), saved.args),
				"対象が変わりました。もう一度試算してください。",
			);
			const up = tryEntry(ledger, saved.day, saved.id, saved.args);
			must(
				eq(up.entries, saved.entries),
				"仕訳が変わりました。もう一度試算してください。",
			);
		});
	};
	choose.onchange = () => {
		scope = choose.value;
		refresh(undefined, true);
		remember?.(scope);
	};
	source.onchange = reason.oninput = invalidate;
	root.refreshGrir = refresh;
	refresh();
}

function grirLessonView(scope, mode = scope.mode, selection = scope.selected) {
	const ids = reportRows(
		db,
		scope.day,
		mode === "MR11" ? "grir-position" : "grir-maintenance",
	);
	if (selection)
		must(
			ids.some((r) => (mode === "MR11" ? r.po : r.maintenance) === selection),
			"この基準日に存在する発注または整備伝票を選んでください。",
		);
	grirDesk(
		$("screen"),
		() => db,
		{ ...scope, mode, selected: selection },
		async (_at, args, check) => {
			check(db);
			await submit(args.join(" "));
			return null;
		},
	);
}
function grirLessonSteps() {
	const answered = "2026-08-28",
		aug = "2026-08-31",
		sep = "2026-09-01",
		late = "2026-09-02";
	const normal = (day, selected, action = "inspect") => ({
		day,
		selected,
		action,
		mode: "MR11",
	});
	const show = (day, action = "inspect") => ({
		day,
		selected: "MAINT-104",
		action,
		mode: "MR11SHOW",
	});
	const page = book.seminars["field-guide"].cards.find(
		(card) => card.section === "追加請求が来ないときの勘定整備",
	).page;
	const note =
		"MR11 発注番号 で入庫別の台帳、MR11SHOW 整備伝票 で元の仕訳と取消を照会する。未処理額は（入庫数 − 請求済数量 − 整備済数量）× 発注単価。標準価格の在庫品では整備の相手勘定は価格差異となる。この演習では、整備の対象を仕入先の回答で確かめる。";
	function read(title, brief, prompt, scope, answer, explain) {
		return {
			...step(title, brief, prompt, note, (raw, env) => {
				must(
					canon(raw) === answer(env.db),
					"発注、基準日、入庫別の数量と金額を照合してください。",
				);
				return { message: explain };
			}),
			grir: scope,
			page,
		};
	}
	function entry(id, day, args, brief, scope) {
		return {
			...step(
				id + "　" + brief,
				brief,
				args.split(" ")[0].toUpperCase() + " …",
				note,
				(raw) => {
					must(
						canon(raw) === canon(args),
						"対象・参照・数量を受け取った書類に照合してください。",
					);
					return {
						event: day + " " + id + " " + args,
						showDoc: id,
						message: brief,
					};
				},
			),
			grir: scope,
			page,
		};
	}
	const amount = (ledger, day, po) => {
		const rows = reportRows(ledger, day, "grir-position").filter(
			(r) => r.po === po,
		);
		return rows
			.reduce((total, r) => total + BigInt(r.pending_invoice_JPY), 0n)
			.toString();
	};
	return [
		read(
			"同額二件を発注番号で分ける",
			"仕入先 RIM から回答 RIM-0831 が届いた。「PO-104 は納品8本、請求済み4本で精算済み。残り4本の請求予定なし」。PO-140 の回答はまだない。回答の対象発注・対象本数・金額を報告する。",
			"発注 本数 円額",
			normal(answered, "PO-104"),
			(l) => {
				const rows = reportRows(l, answered, "grir-position").filter(
					(r) => r.po === "PO-104",
				);
				return [
					"PO-104",
					rows.reduce((s, r) => s + Number(r.outstanding), 0),
					amount(l, answered, "PO-104"),
				].join(" ");
			},
			"同額の PO-140 は今回の回答の対象外。入庫 GR-A と GR-B に残る2本ずつを確認した。",
		),
		entry(
			"ACK-104",
			"2026-08-28",
			"grir-confirm PO-104 RIM-0831",
			"仕入先回答 RIM-0831 を PO-104 に記録する。",
			normal("2026-08-28", "PO-104", "grir-confirm"),
		),
		entry(
			"MAINT-104",
			aug,
			"grir-maintain ACK-104",
			"8月末の差額を試算し、確認伝票 ACK-104 を参照して整備を転記する。",
			normal(aug, "PO-104", "grir-maintain"),
		),
		read(
			"整備仕訳を引き継ぐ",
			"整備仕訳を開き、借方・貸方の勘定番号と金額を報告する。仕入先への追加支払が生じるかを確かめる。",
			"借方勘定 貸方勘定 円額",
			show(aug),
			(l) => {
				const rows = journalEntry(l, "MAINT-104", aug).items.rows;
				return [rows[0][1], rows[1][1], rows[0][3]].join(" ");
			},
			"借方 2100 GR/IR、貸方 5200 購入価格差異。買掛金・在庫・預金に転記はない。",
		),
		read(
			"回答待ちの発注を残す",
			"PO-140 の追加請求待ち金額を報告する。8月末の別の発注に整備仕訳を流用できるか検討せよ。",
			"未処理額",
			normal(aug, "PO-140"),
			(l) => amount(l, aug, "PO-140"),
			"PO-140 の12,800円は未処理のまま残る。",
		),
		entry(
			"CANCEL-104",
			sep,
			"grir-cancel MAINT-104 LATE-INVOICE",
			"翌日、仕入先が回答を訂正した。根拠 LATE-INVOICE を付け、元の整備 MAINT-104 を取り消す。",
			show(sep, "grir-cancel"),
		),
		entry(
			"BILL-LATE",
			late,
			"bill-part GR-A 1 3200",
			"訂正後の請求書は GR-A の1本・3,200円。部分請求を記帳する。",
			normal(late, "PO-104"),
		),
		read(
			"基準日をまたぐ残高を報告する",
			"8月31日の PO-104 の未処理額、9月2日の同発注の未処理額、9月2日の PO-140 の未処理額を報告する。",
			"8月の104 9月の104 9月の140",
			normal(late, "PO-104"),
			(l) =>
				[
					amount(l, aug, "PO-104"),
					amount(l, late, "PO-104"),
					amount(l, late, "PO-140"),
				].join(" "),
			"8月末は整備済み、9月2日は追加請求後の3本を確認した。PO-140 の4本はこの間変わらない。",
		),
	];
}
