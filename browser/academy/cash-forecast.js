// The same Rust calculation supplies both the command-line report and these two desks.
const cashFlowCodes = ["F2332", "F0735"];
const cashViews = {
	FORECAST: "Liquidity Forecast（資金繰り予測）",
	POSITION: "Cash Position（資金ポジション）",
	ACTUAL: "Actual Cash Flows（入出金実績）",
};
function forecastEnd(day) {
	must(calendarDate(day), "基準日を YYYY-MM-DD で入力してください。");
	const date = new Date(day + "T00:00:00Z");
	date.setUTCDate(date.getUTCDate() + 30);
	return date.getUTCFullYear() > 9999
		? "9999-12-31"
		: date.toISOString().slice(0, 10);
}
function cashScope(args) {
	const [
		asOf = workDate(),
		until = forecastEnd(asOf),
		reserve = "20000",
		rawScope = companyCode,
		rawView = "FORECAST",
		from = asOf.slice(0, 7) + "-01",
	] = args;
	const scope = canon(rawScope),
		view = canon(rawView);
	must(
		args.length <= 6 &&
			calendarDate(asOf) &&
			calendarDate(until) &&
			calendarDate(from) &&
			from <= asOf &&
			asOf <= until,
		"実績の開始日 ≦ 基準日 ≦ 予測末日の順で YYYY-MM-DD を入力してください。",
	);
	must(
		/^\d{1,19}$/.test(reserve) && BigInt(reserve) <= 9223372036854775807n,
		"留保額は0以上の整数（円）で入力してください。",
	);
	must(
		scope === "GROUP" || Object.hasOwn(companies, scope),
		"対象は L001、H001、GROUP のいずれかです。",
	);
	must(
		Object.hasOwn(cashViews, view),
		"FORECAST、POSITION、ACTUAL から表示を選んでください。",
	);
	return { asOf, until, reserve, scope, view, from };
}
const cashArgs = (s) =>
	[s.asOf, s.until, s.reserve, s.scope, s.view, s.from].join(" ");
async function cashForecastSnapshot(codes) {
	const keys = [transferRegisterKey, transferReleaseKey];
	const books = companyStore
		? await accessCompanyBooks(codes, null, [], keys)
		: {
				...temporaryEvents,
				...Object.fromEntries(
					keys.map((k) => [k, tabDeskRegisters.get(k) || []]),
				),
			};
	const releases = new Map(
		books[transferReleaseKey].map((r) => [r.request, r.day]),
	);
	const requests = books[transferRegisterKey]
		.filter((r) => releases.has(r.id))
		.map((r) => ({
			id: r.id,
			reference: r.ref,
			due: r.day,
			released: releases.get(r.id),
			payer: r.payer,
			receiver: r.receiver,
			amount: r.amount,
		}));
	return { books, requests };
}
function readCashForecast(ledger, s, requests = []) {
	return JSON.parse(
		ledger.query(
			"/api/cash-forecast",
			new URLSearchParams({
				day: s.asOf,
				until: s.until,
				reserve: s.reserve,
				requests: JSON.stringify(requests),
			}).toString(),
		),
	);
}
async function cashFlowDesk(target, code, s) {
	const itemsOnly = code === "F0735";
	const panel = element("section", "");
	panel.className = "cash-flow-desk";
	target.replaceChildren(panel);
	const guide = element("details", "");
	guide.append(
		element("summary", "そもそも資金繰りとは？"),
		element(
			"p",
			"支払日に口座のお金が足りるかを、今日の預金とこれからの入出金で確かめる仕事です。たとえば親会社から余資の振替を頼まれたら、工場が次の仕入代金を払える額を手元に残します。",
		),
		element(
			"p",
			"ここでは各社の円建て帳簿を使います。請求の期日は入出金を仮定する日です。未消込の反対明細は同じ会社・取引先・補助元帳の早い期日から予測額に充てます。伝票の消込は別の業務です。",
		),
	);
	for (const p of guide.querySelectorAll("p")) linkTerms(p);
	panel.append(guide);
	const form = element("form", "");
	form.className = "partner-filter";
	function input(caption, value, type, term) {
		const i = element("input", "");
		i.type = type;
		i.value = value;
		i.required = true;
		i.setAttribute("aria-label", caption);
		form.append(glossaryField(caption, i, term));
		return i;
	}
	function select(caption, list, value) {
		const i = element("select", "");
		i.setAttribute("aria-label", caption);
		for (const [k, v] of Object.entries(list)) i.add(new Option(v, k));
		i.value = value;
		form.append(glossaryField(caption, i));
		return i;
	}
	const scope = select(
		"照会する会社",
		{ L001: "L001　工場", H001: "H001　親会社", GROUP: "両社の比較" },
		s.scope,
	);
	const asOf = input("基準日", s.asOf, "date", "key-date"),
		until = input("予測末日", s.until, "date");
	const reserve = input("各社の留保額（円）", s.reserve, "text");
	reserve.inputMode = "numeric";
	reserve.maxLength = 19;
	const view = itemsOnly ? null : select("表示するレポート", cashViews, s.view);
	const from = input("実績の開始日", s.from, "date");
	const apply = element("button", "条件を適用");
	apply.type = "submit";
	form.append(apply);
	panel.append(form);
	form.onsubmit = (e) => {
		e.preventDefault();
		try {
			const criteria = cashScope([
				asOf.value,
				until.value,
				reserve.value,
				scope.value,
				view?.value || s.view,
				from.value,
			]);
			runCompany(code + " " + cashArgs(criteria));
		} catch (error) {
			status.textContent = error.message || String(error);
		}
	};
	const chartDates = new Map();
	let filters = { ...(practiceState.cashFlowFilter || {}) },
		opened = null,
		version = 0,
		books,
		quotes = [];
	const results = element("section", "");
	results.className = "cash-flow-results";
	const status = element("p", "");
	status.setAttribute("role", "status");
	function remember() {
		practiceState.cashFlowFilter = { ...filters };
		savePractice();
	}
	function goItems(company, extra = {}) {
		practiceState.cashReturn = s;
		practiceState.cashFlowFilter = { ...extra };
		savePractice();
		runCompany("F0735 " + cashArgs({ ...s, scope: company }));
	}
	let level, keyword, dateFilter;
	if (itemsOnly) {
		const lookup = element("div", "");
		lookup.className = "partner-filter";
		level = element("select", "");
		level.setAttribute("aria-label", "確度区分");
		for (const [k, v] of [
			["", "すべて"],
			["ACTUAL", "ACTUAL　実績"],
			["SI_CIT", "SI_CIT　支払実行済・引落待ち"],
			["LAB_REQ", "LAB_REQ　リリース済み支払依頼（教材）"],
			["REC_N", "REC_N　売掛明細"],
			["PAY_N", "PAY_N　買掛明細"],
		])
			level.add(new Option(v, k));
		level.value = filters.level || "";
		keyword = element("input", "");
		keyword.type = "search";
		keyword.value = filters.query || "";
		keyword.setAttribute("aria-label", "伝票・取引先・参照");
		dateFilter = element("input", "");
		dateFilter.type = "date";
		dateFilter.value = filters.date || "";
		lookup.append(
			glossaryField("確度区分", level, "certainty-level"),
			glossaryField("伝票・取引先・参照", keyword),
			glossaryField("予測日・実績日", dateFilter),
		);
		addButton(lookup, "明細の絞り込みを解除", () => {
			level.value = keyword.value = dateFilter.value = "";
			filters = {};
			remember();
			opened = null;
			render();
		});
		for (const control of [level, keyword, dateFilter])
			control.addEventListener("input", () => {
				filters = {
					level: level.value,
					query: keyword.value,
					date: dateFilter.value,
				};
				remember();
				opened = null;
				render();
			});
		panel.append(lookup);
	}
	panel.append(status, results);
	const yen = (v) => BigInt(v).toLocaleString("ja-JP") + "円";
	function numbers(parent, entries) {
		const dl = element("dl", "");
		dl.className = "cash-flow-figures";
		for (const [title, value] of entries)
			dl.append(element("dt", title), element("dd", yen(value)));
		parent.append(dl);
	}
	function grid(parent, columns, rows, openRow) {
		const outer = element("div", "");
		outer.className = "grid-scroll";
		const table = element("table", "");
		const tr = table.createTHead().insertRow();
		for (const c of columns) tr.append(element("th", c));
		const body = table.createTBody();
		rows.forEach((r, i) => {
			const line = body.insertRow();
			for (const v of r) line.append(element("td", v));
			if (openRow) openRow(line.insertCell(), i);
		});
		outer.append(table);
		parent.append(outer);
	}
	function drawCompany(q) {
		const article = element("section", "");
		article.className = "cash-flow-company";
		article.dataset.company = q.company;
		article.append(element("h3", q.company + "　" + companies[q.company].name));
		results.append(article);
		if (s.view === "ACTUAL") {
			const actual = q.items.filter(
				(i) => i.level === "ACTUAL" && i.posted >= s.from,
			);
			let incoming = 0n,
				outgoing = 0n;
			for (const i of actual) {
				const n = BigInt(i.amount);
				if (n > 0n) incoming += n;
				else outgoing += n;
			}
			numbers(article, [
				["期間の入金", incoming],
				["期間の出金", outgoing],
				["期間純増減", incoming + outgoing],
				["期末の帳簿預金", q.actual],
			]);
			addButton(article, "入出金実績の明細（F0735）", () =>
				goItems(q.company, { level: "ACTUAL" }),
			);
			return;
		}
		const transit = q.items
			.filter((i) => i.level === "SI_CIT")
			.reduce((n, i) => n + BigInt(i.amount), 0n);
		if (s.view === "POSITION") {
			numbers(article, [
				["基準日の帳簿預金", q.actual],
				["支払実行済・引落待ち", transit],
				["引落を見込んだ残高", BigInt(q.actual) + transit],
			]);
			addButton(article, "引落待ちの明細（F0735）", () =>
				goItems(q.company, { level: "SI_CIT" }),
			);
			addButton(article, "銀行明細の受領状況（F6388）", () => {
				switchCompany(q.company);
				runCompany("F6388 " + s.asOf);
			});
			return;
		}
		numbers(article, [
			["基準日の帳簿預金", q.actual],
			["予測末日の残高", q.planned],
			["期間中の最低予測残高（" + q.lowDate + "）", q.lowest],
			["入金を見込まない残高", q.prudent],
			["留保後に送り出せる上限", q.ceiling],
		]);
		if (BigInt(q.shortfall) > 0n)
			article.append(
				element("p", "留保額まで " + yen(q.shortfall) + " 不足します。"),
			);
		cashTimelineFigure(article, q, chartDates, (date) =>
			goItems(q.company, { date }),
		);
		article.append(element("h4", "残高が動く日"));
		grid(
			article,
			["日付", "予想入金", "予想出金", "支払依頼", "引落待ち", "予測残高"],
			q.timeline.map((d) => [
				d.date,
				yen(d.receipts),
				yen(d.payments),
				yen(d.requests),
				yen(d.transit),
				yen(d.planned),
			]),
		);
		if (q.buckets.length) {
			article.append(element("h4", "取引先ごとの期日"));
			grid(
				article,
				["日付", "取引先", "未消込額", "仮充当額", "予測額", "内訳"],
				q.buckets.map((b) => [
					b.date,
					b.party,
					yen(b.gross),
					yen(b.offset),
					yen(b.expected),
				]),
				(cell, i) => {
					const b = q.buckets[i];
					addButton(cell, "明細", () =>
						goItems(q.company, {
							level: b.account === "1100" ? "REC_N" : "PAY_N",
							party: b.party,
							date: b.date,
						}),
					).setAttribute(
						"aria-label",
						b.party + " " + b.date + " " + b.account + " の明細",
					);
				},
			);
		}
		addButton(article, "会社の資金明細（F0735）", () => goItems(q.company));
	}
	function drawItems() {
		const query = (filters.query || "").normalize("NFKC").toUpperCase().trim();
		let total = 0;
		if (filters.party)
			results.append(
				element(
					"p",
					"引継いだ取引先　" +
						filters.party +
						"。同じ補助元帳の未充当明細も表示します。",
				),
			);
		for (const q of quotes) {
			const matches = q.items.filter((i) => {
				if (
					(filters.level && i.level !== filters.level) ||
					(filters.party && i.party !== filters.party)
				)
					return false;
				if (i.level === "ACTUAL" && i.posted < s.from) return false;
				if (i.level !== "ACTUAL" && i.effective && i.effective > s.until)
					return false;
				if (
					filters.date &&
					(i.level === "ACTUAL" ? i.posted : i.effective) !== filters.date &&
					!(filters.party && i.timing === "offset")
				)
					return false;
				return (
					!query ||
					[i.doc, i.reference, i.party, i.account, i.source]
						.join(" ")
						.toUpperCase()
						.includes(query)
				);
			});
			if (!matches.length) continue;
			total += matches.length;
			const group = element("section", "");
			group.className = "cash-flow-company";
			group.dataset.company = q.company;
			group.append(element("h3", q.company + "　" + companies[q.company].name));
			results.append(group);
			const timing = {
				booked: "記帳済み",
				in_transit: "銀行引落待ち",
				released: "リリース済み・支払未実行",
				offset: "未充当の反対明細",
				dated: "期日あり",
				undated: "期日未定",
			};
			grid(
				group,
				[
					"伝票",
					"区分",
					"取引先",
					"記帳日",
					"期日",
					"符号付金額",
					"状態",
					"証憑",
				],
				matches.map((i) => [
					i.doc,
					i.level,
					i.party || "—",
					i.posted,
					i.level === "ACTUAL" ? "—" : i.due || "—",
					yen(i.amount),
					timing[i.timing],
				]),
				(cell, idx) => {
					const item = matches[idx];
					if (item.level === "LAB_REQ") {
						addButton(cell, "支払依頼 " + item.doc + " を開く", () =>
							runCompany("F0691 " + item.doc),
						);
						return;
					}
					const link = addButton(cell, "原伝票", () => {
						opened = { company: q.company, doc: item.doc };
						showSource();
						source.focus();
					});
					link.dataset.doc = item.doc;
					link.setAttribute(
						"aria-label",
						q.company + " " + item.doc + " の原伝票",
					);
				},
			);
		}
		status.textContent =
			total +
			" 明細。実績は指定期間、予定は予測末日までの額です。期日未定・未充当の明細も含みます。";
	}
	const source = element("section", "");
	source.className = "cash-flow-source";
	source.tabIndex = -1;
	panel.append(source);
	function showSource() {
		source.replaceChildren();
		if (!opened) return;
		const { company, doc } = opened,
			db = companyLedger(company, books[company] || []);
		try {
			source.append(element("h3", company + "　原伝票 " + doc));
			drawJournalEntry(source, journalEntry(db, doc, s.asOf));
			addButton(source, "元の明細に戻る", () => {
				opened = null;
				source.replaceChildren();
				Array.from(results.querySelectorAll("button[data-doc]"))
					.find(
						(b) =>
							b.dataset.doc === doc &&
							b.closest("[data-company]").dataset.company === company,
					)
					?.focus();
			});
		} finally {
			db.free();
		}
	}
	function render() {
		if (!panel.isConnected) return;
		const focused = document.activeElement;
		const chart = focused?.dataset.cashChart;
		const key = focused?.dataset.doc,
			priorCompany = focused?.closest("[data-company]")?.dataset.company;
		results.replaceChildren();
		if (itemsOnly) drawItems();
		else {
			if (s.scope === "GROUP")
				results.append(
					element(
						"p",
						"両社の帳簿預金の合計　" +
							yen(quotes.reduce((a, q) => a + BigInt(q.actual), 0n)) +
							"。留保額と送金上限は会社ごとに計算します。",
					),
				);
			for (const q of quotes) drawCompany(q);
			status.textContent =
				s.view === "FORECAST"
					? "送金上限は、将来の入金を見込まず、期日までの買掛金の総額、リリース済みの支払依頼、銀行引落待ちを差し引いて求めます。期日不明の買掛金も基準日で留保します。"
					: s.view === "ACTUAL"
						? "期間中に預金勘定に記帳した入出金を集計します。"
						: "基準日に記帳済みの預金と銀行引落待ちを照合します。";
		}
		showSource();
		if (chart)
			results
				.querySelector('input[data-cash-chart="' + chart + '"]')
				?.focus({ preventScroll: true });
		if (key)
			Array.from(results.querySelectorAll("button[data-doc]"))
				.find(
					(b) =>
						b.dataset.doc === key &&
						b.closest("[data-company]").dataset.company === priorCompany,
				)
				?.focus({ preventScroll: true });
	}
	const nav = element("div", "");
	nav.className = "action-row";
	if (itemsOnly)
		addButton(nav, "資金繰り予測へ戻る（F2332）", () =>
			runCompany("F2332 " + cashArgs(practiceState.cashReturn || s)),
		);
	else
		addButton(nav, "同じ基準日で資金集中の振替案を開く（F3265）", () =>
			runCompany("F3265 " + s.asOf),
		);
	panel.append(nav);
	target.refreshCashForecast = async () => {
		const sequence = ++version;
		const codes = s.scope === "GROUP" ? Object.keys(companies) : [s.scope];
		const snapshot = await cashForecastSnapshot(codes);
		if (!panel.isConnected || sequence !== version) return;
		books = snapshot.books;
		quotes = codes.map((c) => {
			const db = companyLedger(c, books[c] || []);
			try {
				return readCashForecast(db, s, snapshot.requests);
			} finally {
				db.free();
			}
		});
		render();
	};
	await target.refreshCashForecast();
	if (panel.isConnected) (itemsOnly ? keyword : scope).focus();
}

function cashForecastLessonQuote(ledger, stage) {
	return readCashForecast(ledger, {
		asOf: stage === 5 ? "2026-08-01" : "2026-07-31",
		until: "2026-08-31",
		reserve: "20000",
	});
}
function cashForecastSteps() {
	const lessons = [
		[
			"預金と引落待ちを分ける",
			"工場の帳簿預金と、すでに実行した振込が銀行から引き落とされた後の残高を順に答える。",
			"帳簿預金 見込残高",
			"支払実行で出金仮勘定が立ちました。銀行が引き落とすまでは、勘定1000にその出金は記帳されていません。",
			"110000 102000",
			(q) =>
				q.actual + " " + (BigInt(q.actual) + BigInt(q.timeline[0].transit)),
		],
		[
			"同額の二枚と一件の入金",
			"AO 宛ての請求書が二枚ある。入金をすでに帳簿に記録した証拠となる伝票IDと、入金額を答える。",
			"伝票ID 入金額",
			"同じ伝票には預金の借方と売掛金の貸方が立ちます。どちらの請求を消し込むかは、相手の支払通知と照合します。",
			"BANK 10000",
			(q) => {
				const i = q.items.find(
					(i) => i.timing === "offset" && i.party === "AO",
				);
				return i.doc + " " + -BigInt(i.amount);
			},
		],
		[
			"得意先と仕入先を区別する",
			"AO は得意先でも仕入先でもある。8月10日にAOから見込む入金額と、8月5日にAOへ支払う額（正数）を答える。",
			"入金額 支払額",
			"工場の予測では同じ取引先でも売掛と買掛を別に集計します。総額と、未充当入金を差し引いた見込額を比べてください。",
			"10000 24000",
			(q) =>
				q.buckets.find((b) => b.party === "AO" && b.account === "1100")
					.expected +
				" " +
				-BigInt(
					q.buckets.find((b) => b.party === "AO" && b.account === "2000")
						.expected,
				),
		],
		[
			"入金より先に支払が来る日を探す",
			"8月末までのうち、日末の予測残高が最も低い日と金額を答える。",
			"YYYY-MM-DD 残高",
			"月末に必要な残高があるだけでは、月の途中の請求を払えるとは限りません。日付順に残高を追います。",
			"2026-08-05 78000",
			(q) => q.lowDate + " " + q.lowest,
		],
		[
			"親会社へ送金上限を返答する",
			"親会社が90,000円の振替を打診した。工場には20,000円を留保し、今後の入金に頼らずに支払う。工場の送金上限と、打診額がそれを超える額を順に答える。",
			"上限 超過額",
			"支払依頼・引落待ち・期限の来る買掛金を控除した残高から、留保額を引きます。振替案を作っただけでは両社の預金は動きません。",
			"58000 32000",
			(q) => q.ceiling + " " + (90000n - BigInt(q.ceiling)),
		],
		[
			"翌日の消込後を照会する",
			"翌日、工場は入金を AR-A と消し込んだ。AO の売掛金で残った請求書のIDと金額を答える。",
			"伝票ID 金額",
			"予測上の仮充当と、仕訳に基づく消込の証拠を区別します。前日の資金明細には二枚あった請求書のどちらが残ったかを確かめましょう。",
			"AR-B 10000",
			(q) => {
				const i = q.items.find((i) => i.level === "REC_N" && i.party === "AO");
				return i.doc + " " + i.amount;
			},
		],
	];
	return lessons.map(([title, brief, prompt, notes, example, answer], i) => ({
		...step(
			title,
			brief,
			prompt,
			notes,
			(raw, env) => {
				const q = cashForecastLessonQuote(env.db, i);
				must(
					canon(raw) === answer(q),
					"証憑の日付、会社、金額の向きを照合してください。",
				);
				return { message: notes };
			},
			example,
		),
		cashForecastStage: i,
	}));
}
function cashForecastLessonDesk(root, ledger, stage) {
	const q = cashForecastLessonQuote(ledger, stage);
	const panel = element("section", "");
	panel.className = "cash-flow-lesson";
	panel.append(element("h3", q.company + "　資金担当の引継票　" + q.asOf));
	root.replaceChildren(panel);
	if (stage === 3) cashTimelineFigure(panel, q, new Map());
	const data =
		stage === 0
			? {
					columns: ["確度区分", "内容", "円"],
					rows: [
						["ACTUAL", "銀行勘定の残高", q.actual],
						["SI_CIT", "実行済みの振込", q.timeline[0].transit],
					],
				}
			: stage === 1 || stage === 5
				? {
						columns: ["伝票", "区分", "取引先", "円"],
						rows: q.items
							.filter((i) => i.party === "AO")
							.map((i) => [i.doc, i.level, i.party, i.amount]),
					}
				: stage === 2
					? {
							columns: [
								"期日",
								"勘定",
								"取引先",
								"総額",
								"未充当から控除",
								"見込額",
							],
							rows: q.buckets.map((b) => [
								b.date,
								b.account,
								b.party,
								b.gross,
								b.offset,
								b.expected,
							]),
						}
					: stage === 3
						? {
								columns: [
									"日付",
									"予想入金",
									"予想出金",
									"引落待ち",
									"予測残高",
								],
								rows: q.timeline.map((d) => [
									d.date,
									d.receipts,
									d.payments,
									d.transit,
									d.planned,
								]),
							}
						: {
								columns: ["照合する条件", "円"],
								rows: [
									["帳簿の預金", q.actual],
									["引落を待つ支払", q.timeline[0].transit],
									[
										"期間中に支払う買掛金",
										q.timeline
											.reduce((n, d) => n + BigInt(d.grossPayments), 0n)
											.toString(),
									],
									["留保額", q.reserve],
									["親会社の打診額", "90000"],
								],
							};
	const scroll = element("div", "");
	scroll.className = "grid-scroll";
	panel.append(scroll);
	drawGrid(data, scroll);
	if (stage === 1 || stage === 5) {
		const detail = element("div", "");
		detail.className = "grid-scroll";
		for (const doc of [
			...new Set(q.items.filter((i) => i.party === "AO").map((i) => i.doc)),
		])
			addButton(panel, "原伝票 " + doc, () => {
				detail.replaceChildren();
				drawJournalEntry(detail, journalEntry(ledger, doc, q.asOf));
			});
		panel.append(detail);
	}
}

// Horizontal distances are calendar days; the selector moves between dates on
// which the projected balance changes. Only drawing coordinates use floats.
function cashTimelineFigure(parent, q, remembered, onDrill) {
	const points = [...q.timeline];
	if (points.at(-1).date !== q.until)
		points.push({ ...points.at(-1), date: q.until });
	const figure = element("figure", "");
	figure.className = "cash-flow-chart";
	const caption = element("figcaption", "日末残高の推移");
	const canvas = element("canvas", "");
	canvas.width = 720;
	canvas.height = 180;
	canvas.setAttribute("role", "img");
	canvas.setAttribute(
		"aria-label",
		q.asOf +
			" から " +
			q.until +
			" までの日末残高。正確な金額は下の変動日で確認できます。",
	);
	const dates = element("div", "");
	dates.className = "cash-chart-dates";
	dates.append(element("span", q.asOf), element("span", q.until));
	figure.append(
		caption,
		canvas,
		dates,
		element(
			"p",
			"実線　予測残高　／　破線　入金を見込まない残高　／　点線　留保額 " +
				displayYen(q.reserve),
		),
	);
	const control = element("input", "");
	control.type = "range";
	control.min = "0";
	control.max = String(points.length - 1);
	control.step = "1";
	control.value = String(
		Math.max(
			0,
			points.findIndex((d) => d.date === remembered.get(q.company)),
		),
	);
	control.disabled = points.length === 1;
	control.dataset.cashChart = q.company;
	const label = q.company + " の変動日";
	control.setAttribute("aria-label", label);
	figure.append(glossaryField(label, control));
	const readout = element("p", "");
	readout.className = "cash-chart-reading";
	readout.setAttribute("role", "status");
	figure.append(readout);
	if (onDrill)
		addButton(figure, "この日の資金明細（F0735）", () =>
			onDrill(points[Number(control.value)].date),
		);
	parent.append(figure);
	const ctx = canvas.getContext("2d");
	const values = points.flatMap((d) => [Number(d.planned), Number(d.prudent)]);
	let low = Number(q.reserve),
		high = low;
	for (const v of values) {
		low = Math.min(low, v);
		high = Math.max(high, v);
	}
	const span = high - low || Math.max(1, Math.abs(high) * 0.1);
	const start = Date.parse(q.asOf + "T00:00:00Z"),
		end = Date.parse(q.until + "T00:00:00Z");
	const x = (d) =>
		15 +
		((Date.parse(d + "T00:00:00Z") - start) / Math.max(1, end - start)) * 690;
	const y = (v) => 155 - ((Number(v) - low) / span) * 130;
	function refresh() {
		const active = points[Number(control.value)];
		remembered.set(q.company, active.date);
		const message =
			active.date +
			"　予測 " +
			displayYen(active.planned) +
			" ／ 入金を見込まない場合 " +
			displayYen(active.prudent);
		readout.textContent = message;
		control.setAttribute("aria-valuetext", message);
		if (!ctx) return;
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		const line = (color, dash, draw) => {
			ctx.beginPath();
			ctx.lineWidth = 3;
			ctx.strokeStyle = color;
			ctx.setLineDash(dash);
			draw();
			ctx.stroke();
		};
		line("#e8bc71", [3, 7], () => {
			ctx.moveTo(10, y(q.reserve));
			ctx.lineTo(710, y(q.reserve));
		});
		for (const [field, color, dash] of [
			["planned", "#66ddcf", []],
			["prudent", "#dae4f2", [10, 6]],
		]) {
			line(color, dash, () => {
				let prior = points[0][field];
				ctx.moveTo(x(points[0].date), y(prior));
				for (const p of points) {
					ctx.lineTo(x(p.date), y(prior));
					ctx.lineTo(x(p.date), y(p[field]));
					prior = p[field];
				}
			});
		}
		line("#8499b1", [2, 7], () => {
			ctx.moveTo(x(active.date), 12);
			ctx.lineTo(x(active.date), 166);
		});
		ctx.beginPath();
		ctx.arc(x(active.date), y(active.planned), 5, 0, Math.PI * 2);
		ctx.fillStyle = "#66ddcf";
		ctx.fill();
	}
	control.oninput = refresh;
	refresh();
}
