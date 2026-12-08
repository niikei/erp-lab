function documentTraceDetails(getLedger, asOf, title, doc, key, open) {
	const details = element("details", "");
	details.dataset.trace = key;
	details.append(element("summary", title + "　" + doc));
	details.open = open;
	details.ontoggle = () => {
		if (!details.isConnected || !details.open || details.childElementCount > 1)
			return;
		const t = JSON.parse(
			getLedger().query(
				"/api/trace",
				new URLSearchParams({ id: doc, day: asOf }).toString(),
			),
		);
		// The trace uses a left join and retains a header even for a
		// clearing that has no G/L posting lines.
		const ordinal = t.entries.columns.indexOf("ordinal");
		t.entries.rows = t.entries.rows.filter((row) => row[ordinal]);
		const [posted, , kind, args] = t.header.rows[0];
		details.append(element("p", [posted, kind, args].join("　")));
		for (const [label, data] of [
			["仕訳行", t.entries],
			["参照元伝票", t.sources],
			["後続伝票", t.subsequent],
		]) {
			details.append(element("b", label + "　" + data.rows.length + " 件"));
			if (data.rows.length) {
				const scroll = element("div", "");
				scroll.className = "grid-scroll";
				const headings = {
					day: "転記日",
					id: "伝票",
					kind: "取引",
					arguments: "記録内容",
					ordinal: "行",
					account: "勘定",
					name: "勘定名",
					debit_minus_credit: "借方−貸方",
				};
				drawGrid(
					{
						columns: data.columns.map((k) => headings[k] || k),
						rows: data.rows,
					},
					scroll,
				);
				details.append(scroll);
			}
		}
	};
	return details;
}
// A key date is the close of the specified posting day.
const partnerAccounts = {
	FBL1N: "2000",
	F0712: "2000",
	FBL5N: "1100",
	F0711: "1100",
};
function partnerSelection(args, defaultDay) {
	const [party = "*", ...options] = args;
	let status = "OPEN",
		asOf = defaultDay;
	if (
		options.length &&
		["OPEN", "CLEARED", "ALL"].includes(options[0].toUpperCase())
	)
		status = options.shift().toUpperCase();
	if (options.length) asOf = options.shift();
	must(
		!options.length && calendarDate(asOf),
		"取引先 状態 基準日 の順で指定してください。例　AO CLEARED 2026-08-01",
	);
	return { party, status, asOf };
}
function partnerRows(ledger, code, { party, status, asOf }) {
	const grid = report(ledger, asOf, "partner-items");
	return grid.rows
		.map((row) => Object.fromEntries(grid.columns.map((k, i) => [k, row[i]])))
		.filter(
			(r) =>
				r.account === partnerAccounts[code] &&
				(party === "*" || r.party.toUpperCase() === party.toUpperCase()) &&
				(status === "ALL" || r.status.toUpperCase() === status),
		);
}
function partnerWorklist(target, getLedger, code, scope, onSearch) {
	const { party, status, asOf } = scope;
	const supplier = partnerAccounts[code] === "2000";
	const form = element("form", "");
	form.className = "partner-filter";
	const person = element("input", "");
	person.value = party === "*" ? "" : party;
	person.placeholder = "全件";
	const state = element("select", "");
	for (const [value, label] of [
		["OPEN", "未消込"],
		["CLEARED", "消込済"],
		["ALL", "全明細"],
	])
		state.add(new Option(label, value));
	state.value = status;
	const date = element("input", "");
	date.type = "date";
	date.required = true;
	date.value = asOf;
	const submit = element("button", "照会");
	submit.type = "submit";
	form.append(
		glossaryField(
			supplier ? "仕入先" : "得意先",
			person,
			supplier ? "supplier" : "customer",
		),
		glossaryField("状態", state),
		glossaryField("基準日", date, "key-date"),
		submit,
	);
	form.onsubmit = (e) => {
		e.preventDefault();
		onSearch([person.value.trim() || "*", state.value, date.value]);
	};
	const content = element("div", "");
	content.setAttribute("aria-live", "polite");
	content.className = "partner-lines";
	target.replaceChildren(form, content);
	function refresh() {
		const expanded = new Set(
			Array.from(
				content.querySelectorAll("details[open]"),
				(el) => el.dataset.trace,
			),
		);
		const focused = document.activeElement?.closest("summary")?.parentElement;
		const restore =
			focused && content.contains(focused) ? focused.dataset.trace : null;
		content.replaceChildren();
		const rows = partnerRows(getLedger(), code, scope);
		const labels = {
			open: "未消込",
			cleared: "消込済",
			withdrawn: "残余明細の取消",
		};
		content.append(
			element(
				"h3",
				asOf +
					" 現在　" +
					{ OPEN: "未消込", CLEARED: "消込済", ALL: "全明細" }[status] +
					"　" +
					rows.length +
					" 件",
			),
		);
		if (!rows.length)
			content.append(element("p", "該当する明細はありません。"));
		for (const row of rows) {
			const card = element("article", "");
			card.className = "partner-line";
			card.dataset.doc = row.doc;
			const header = element("div", "");
			header.className = "partner-heading";
			header.append(
				element("strong", row.doc + "　" + row.party),
				termLink(
					labels[row.status],
					{
						open: "open-item",
						cleared: "cleared-item",
						withdrawn: "residual-item",
					}[row.status],
				),
			);
			const amount = BigInt(row.signed_JPY);
			const side = amount < 0n ? "貸方 " : "借方 ";
			card.append(
				header,
				element(
					"p",
					[
						row.posting_date,
						side +
							(amount < 0n ? -amount : amount).toLocaleString("ja-JP") +
							" 円",
						row.reference && "参照 " + row.reference,
						row.due && "期日 " + row.due,
					]
						.filter(Boolean)
						.join("　"),
				),
			);
			for (const [title, doc] of [
				["元伝票", row.doc],
				[row.clearing_date + " 消込", row.clearing],
				[row.reset_date + " 消込取消", row.last_reset],
				["取消対象の消込", row.reset_target],
			]) {
				if (!doc) continue;
				const key = [row.doc, title, doc].join("/");
				card.append(
					documentTraceDetails(
						getLedger,
						asOf,
						title,
						doc,
						key,
						expanded.has(key),
					),
				);
			}
			content.append(card);
		}
		if (restore) {
			const found = Array.from(content.querySelectorAll("details")).find(
				(el) => el.dataset.trace === restore,
			);
			(found?.querySelector("summary") || submit).focus({
				preventScroll: true,
			});
		}
	}
	target.refreshPartnerItems = refresh;
	refresh();
	return form;
}

const partnerLessonDay = "2026-08-04";
function showPartnerLesson(code, args) {
	const scope = partnerSelection(args, partnerLessonDay);
	const screen = $("screen");
	const pane = element("section", "");
	pane.id = "partner-investigation";
	pane.dataset.scope = JSON.stringify({
		account: partnerAccounts[code],
		...scope,
	});
	pane.setAttribute("aria-label", code);
	screen.replaceChildren(
		element(
			"h3",
			code +
				"　" +
				(partnerAccounts[code] === "1100" ? "得意先明細" : "仕入先明細"),
		),
		pane,
	);
	partnerWorklist(
		pane,
		() => db,
		code,
		scope,
		(options) => submit([code, ...options].join(" ")),
	);
}
function partnerLessonSteps() {
	function investigation(
		title,
		brief,
		code,
		asOf,
		status,
		prompt,
		notes,
		identify,
	) {
		return {
			...step(title, brief, prompt, notes, (raw, env) => {
				const scope = { party: "AO", status, asOf };
				const viewed = $("partner-investigation")?.dataset.scope;
				must(
					viewed &&
						eq(JSON.parse(viewed), {
							account: partnerAccounts[code],
							...scope,
						}),
					"先に当該取引先・基準日・状態を指定して照会してください。",
				);
				const rows = partnerRows(env.db, code, scope);
				const answer = identify(rows);
				must(
					canon(raw) === answer.join(" "),
					"該当日の伝票番号と参照を読み直してください。",
				);
				return { message: asOf + "　" + answer.join("　") };
			}),
			partnerCode: code,
		};
	}
	return [
		investigation(
			"月末の未消込請求を復元する",
			"得意先 AO の7月末明細を復元する。7月31日の未消込を照会し、参照 S-71 と S-72 の請求伝票番号をこの順に答えよ。",
			"FBL5N",
			"2026-07-31",
			"OPEN",
			"S-71 の伝票　S-72 の伝票",
			"FBL5N AO OPEN 2026-07-31。入金の貸方行と請求の借方行を区別する。",
			(rows) =>
				["S-71", "S-72"].map(
					(ref) => rows.find((r) => r.reference === ref).doc,
				),
		),
		investigation(
			"入金がどの請求を消したか",
			"送金通知は S-72 を指定している。8月1日現在の AO の消込済明細で、入金 BANK の消込を展開し、実際に対応した請求番号と消込伝票番号を答えよ。",
			"FBL5N",
			"2026-08-01",
			"CLEARED",
			"請求伝票　消込伝票",
			"消込伝票の参照元には同じ消込に入った入金と請求がある。",
			(rows) => {
				const bank = rows.find((r) => r.doc === "BANK");
				return [
					rows.find((r) => r.clearing === bank.clearing && r.reference).doc,
					bank.clearing,
				];
			},
		),
		investigation(
			"消込取消の証跡を読む",
			"8月3日の未消込一覧で、いったん消えた請求 AR-A が再び開いた理由を調べよ。取消対象の消込番号、取消伝票番号の順に引き継ぐ。",
			"FBL5N",
			"2026-08-03",
			"OPEN",
			"取消対象　取消伝票",
			"消込取消の元伝票と、実在する入金の転記を区別する。",
			(rows) => {
				const a = rows.find((r) => r.doc === "AR-A");
				return [a.reset_target, a.last_reset];
			},
		),
		investigation(
			"正しい相手との再消込を確認する",
			"8月4日の得意先 AO の全明細を照会し、S-72 の新しい消込伝票番号と、まだ未消込の請求番号を答えよ。",
			"FBL5N",
			"2026-08-04",
			"ALL",
			"新しい消込伝票　未消込請求",
			"元の入金は一件のまま、対応する請求が変わる。",
			(rows) => [
				rows.find((r) => r.reference === "S-72").clearing,
				rows.find((r) => r.status === "open").doc,
			],
		),
		investigation(
			"同じ番号の仕入先を照会する",
			"AO は仕入先でもある。8月4日の仕入先 AO の未消込を調べ、請求の参照番号と貸方金額（絶対値・円）を引き継げ。",
			"FBL1N",
			"2026-08-04",
			"OPEN",
			"請求参照　金額",
			"FBL1N または F0712 で仕入先の補助元帳を開く。",
			(rows) => [rows[0].reference, String(-BigInt(rows[0].signed_JPY))],
		),
	];
}
