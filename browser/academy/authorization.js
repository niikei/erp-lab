// A QAS check reads the shipped training buffer. Only the local diagnostic
// session changes. It has no authority over the normal FI ledger.
const qasUsers = ["MIKA", "REN", "AKI"];
const qasTransactions = ["FB01", "FB02", "FB03"];
const qasCompanies = ["L001", "H001"];
const qasViews = ["SU53", "SU56", "ZFI_AUTH"];
const qasSessionKey = "erp-lab-qas-checks-1";
let qasSession;
function checkQas(user, transaction, company) {
	return JSON.parse(Ledger.qas_check(user, transaction, company));
}
// Fixed incident times in the textbook; ordinary QAS actions supply the actual clock.
function incidentTime(sequence) {
	return new Date(Date.UTC(2026, 6, 31, 0, 40 + sequence)).toISOString();
}
function addQasAttempt(
	state,
	user,
	transaction,
	company,
	at = incidentTime(state.sequence + 1),
) {
	const checks = checkQas(user, transaction, company);
	const attempt = { number: ++state.sequence, user, transaction, company, at };
	state.latest[user] = attempt;
	if (checks.some((row) => !row.matched)) state.failures[user] = attempt;
	return { attempt, checks };
}
function startQas() {
	const state = { sequence: 0, failures: {}, latest: {} };
	addQasAttempt(state, "MIKA", "FB01", "L001");
	return state;
}
function normalQasSession() {
	if (qasSession) return qasSession;
	if (localRecordsAllowed) {
		try {
			const cached = JSON.parse(sessionStorage.getItem(qasSessionKey));
			const validEntries = (entries, failed) =>
				entries &&
				typeof entries === "object" &&
				Object.entries(entries).every(
					([key, a]) =>
						qasUsers.includes(key) &&
						key === a.user &&
						Number.isSafeInteger(a.number) &&
						a.number > 0 &&
						a.number <= cached.sequence &&
						typeof a.at === "string" &&
						Number.isFinite(Date.parse(a.at)) &&
						qasTransactions.includes(a.transaction) &&
						qasCompanies.includes(a.company) &&
						(!failed ||
							checkQas(key, a.transaction, a.company).some(
								(ch) => !ch.matched,
							)),
				);
			if (
				cached &&
				Number.isSafeInteger(cached.sequence) &&
				cached.sequence > 0 &&
				validEntries(cached.latest, false) &&
				validEntries(cached.failures, true)
			)
				qasSession = cached;
		} catch {}
	}
	return (qasSession ??= startQas());
}
function qasCheckGrid(checks, onlyFailures = false) {
	return {
		columns: ["順序", "権限オブジェクト", "検査値", "結果", "一致した権限"],
		rows: checks
			.map((c, i) => [
				String(i + 1),
				c.object,
				c.fields.map(([k, v]) => k + "=" + v).join("　"),
				c.matched ? "許可" : "拒否",
				c.matched || "該当なし",
			])
			.filter((_, i) => !onlyFailures || !checks[i].matched),
	};
}
function qasAttemptName(a) {
	return (
		"受付 " +
		String(a.number).padStart(3, "0") +
		"　" +
		a.user +
		"　" +
		a.transaction +
		"　" +
		a.company
	);
}
function showQas(root, code, user, state, navigate, run) {
	const panel = element("section", "");
	panel.className = "qas-desk";
	panel.setAttribute("aria-label", "QAS 権限診断");
	const title = {
		SU53: "直近に失敗したチェック",
		SU56: "利用者バッファ",
		ZFI_AUTH: "伝票操作の権限を検算",
	}[code];
	panel.append(element("h3", code + "　" + title));
	const form = element("form", ""),
		who = element("select", ""),
		transaction = element("select", ""),
		company = element("select", "");
	form.className = "partner-filter";
	for (const u of qasUsers) who.add(new Option(u, u));
	who.value = user;
	form.append(glossaryField("QAS 利用者", who));
	if (code === "ZFI_AUTH") {
		for (const [t, v] of [
			["FB01", "伝票作成"],
			["FB02", "伝票変更"],
			["FB03", "伝票照会"],
		])
			transaction.add(new Option(t + "　" + v, t));
		for (const c of qasCompanies)
			company.add(new Option(c + "　" + companies[c].name, c));
		transaction.value = state.latest[user]?.transaction || "FB03";
		company.value = state.latest[user]?.company || "L001";
		form.append(
			glossaryField("操作", transaction),
			glossaryField("対象会社", company),
			element("button", "権限を検査"),
		);
	} else form.append(element("button", "照会"));
	form.onsubmit = (event) => {
		event.preventDefault();
		if (code === "ZFI_AUTH") run(who.value, transaction.value, company.value);
		else navigate(code, who.value);
	};
	panel.append(form);
	const body = element("div", "");
	if (code === "SU56") {
		const b = JSON.parse(Ledger.qas_buffer(user));
		body.append(
			element("h4", user + "　有効な権限"),
			termLink("利用者バッファ", "user-authorization-buffer"),
		);
		const start = element(
			"p",
			"START　S_TCODE　TCD=" + b.transactions.join(", "),
		);
		body.append(start);
		for (const grant of b.accounting) {
			const item = element("article", "");
			item.className = "qas-grant";
			item.append(
				element("strong", grant.id + "　F_BKPF_BUK"),
				element(
					"p",
					"BUKRS=" +
						grant.companies.join(", ") +
						"　ACTVT=" +
						grant.activities.join(", "),
				),
			);
			body.append(item);
		}
		if (!b.accounting.length)
			body.append(element("p", "F_BKPF_BUK の割当は0件です。"));
	} else {
		const denied = code === "SU53";
		const attempt = (denied ? state.failures : state.latest)[user];
		if (attempt) {
			body.append(element("h4", qasAttemptName(attempt)));
			body.append(
				element(
					"p",
					"QAS　クライアント 200　" +
						attempt.at.slice(0, 19).replace("T", " ") +
						" UTC",
				),
			);
			const checks = checkQas(user, attempt.transaction, attempt.company);
			if (denied)
				body.append(
					termLink("失敗した権限オブジェクト", "authorization-object"),
				);
			const active = denied ? checks.filter((c) => !c.matched) : checks;
			for (const c of active) {
				const item = element("article", "");
				item.className = "qas-grant";
				item.append(
					element("strong", c.object + "　" + (c.matched ? "許可" : "拒否")),
					element("p", c.fields.map(([k, v]) => k + "=" + v).join("　")),
				);
				if (c.matched) item.append(element("p", "一致した権限　" + c.matched));
				body.append(item);
			}
		} else
			body.append(
				element(
					"p",
					user + (denied ? " の失敗記録は0件です。" : " の検査記録は0件です。"),
				),
			);
	}
	panel.append(body);
	const links = element("div", "");
	links.className = "action-row";
	for (const [id, label] of [
		["SU53", "失敗記録"],
		["SU56", "バッファ"],
		["ZFI_AUTH", "操作を検算"],
	]) {
		if (id !== code)
			addButton(links, id + "　" + label, () => navigate(id, who.value));
	}
	panel.append(
		links,
		element(
			"p",
			"QAS 教材　選んだ利用者の開始権限と会社別活動を検査します。仕訳の更新は0件です。",
		),
	);
	root.replaceChildren(panel);
	return panel;
}
function normalQas(code, args, focusPanel) {
	const state = normalQasSession();
	const user = args[0] || practiceState.qasUser || "MIKA";
	must(
		qasUsers.includes(user),
		"QAS 利用者 MIKA・REN・AKI のいずれかを指定してください。",
	);
	if (code === "ZFI_AUTH" && args.length === 3) {
		addQasAttempt(state, user, args[1], args[2], new Date().toISOString());
		if (localRecordsAllowed) {
			try {
				sessionStorage.setItem(qasSessionKey, JSON.stringify(state));
			} catch {}
		}
	} else
		must(
			args.length <= 1,
			"SU53 利用者、SU56 利用者、または ZFI_AUTH 利用者 取引コード 会社コード と入力してください。",
		);
	practiceState.qasUser = user;
	savePractice();
	const panel = showQas(
		$("company-output"),
		code,
		user,
		state,
		(view, who) => runCompany(view + " " + who, true),
		(who, t, c) => runCompany(["ZFI_AUTH", who, t, c].join(" "), true),
	);
	if (focusPanel) {
		const next =
			args.length === 3
				? panel.querySelector("h4")
				: panel.querySelector("select");
		if (args.length === 3) next.tabIndex = -1;
		next.focus();
	}
}

const qasWorkOrders = [
	["MIKA", "FB03", "L001"],
	["MIKA", "FB03", "H001"],
	["REN", "FB02", "H001"],
	["MIKA", "FB02", "H001"],
];
function qasLessonState(completed) {
	const state = startQas();
	for (const work of qasWorkOrders.slice(0, completed))
		addQasAttempt(state, ...work);
	return state;
}
function qasLessonView(scope, view = scope.view, user = scope.user) {
	showQas(
		$("screen"),
		view,
		user,
		qasLessonState(scope.completed),
		(v, u) => {
			qasLessonView(scope, v, u);
			$("screen").querySelector(".qas-desk select").focus();
		},
		(u, t, c) => submit(["ZFI_AUTH", u, t, c].join(" ")),
	);
}
function qasSteps() {
	const notes =
		"SU53 は選んだ利用者の直近の失敗、SU56 は現在のバッファ。ZFI_AUTH で QAS の検査を実行する。受付番号はこの教材の処理順を表す。";
	function execute(n, brief) {
		const [user, transaction, company] = qasWorkOrders[n];
		return {
			...step(
				transaction + "　" + company,
				brief,
				"ZFI_AUTH 利用者 取引コード 会社コード",
				notes,
				(raw) => {
					must(
						canon(raw) === ["ZFI_AUTH", user, transaction, company].join(" "),
						"依頼票の利用者・操作・対象会社を確かめてください。",
					);
					const state = qasLessonState(n);
					const { attempt, checks } = addQasAttempt(
						state,
						user,
						transaction,
						company,
					);
					return {
						message:
							qasAttemptName(attempt) +
							"　" +
							(checks.every((c) => c.matched) ? "許可" : "拒否"),
						grid: qasCheckGrid(checks),
					};
				},
			),
			qas: { view: "ZFI_AUTH", user, completed: n },
		};
	}
	function inspect(
		completed,
		user,
		view,
		title,
		brief,
		prompt,
		response,
		explanation,
	) {
		return {
			...step(title, brief, prompt, notes, (raw) => {
				const state = qasLessonState(completed),
					attempt = state.failures[user];
				const denied = checkQas(
					user,
					attempt.transaction,
					attempt.company,
				).find((c) => !c.matched);
				const expected = response(
					attempt,
					denied,
					JSON.parse(Ledger.qas_buffer(user)),
				);
				must(
					canon(raw) === expected,
					"利用者、受付順、同じ権限に属する項目値を照合してください。",
				);
				return { message: explanation };
			}),
			qas: { view, user, completed },
		};
	}
	const fields = (a, c) =>
		[c.object, ...c.fields.map(([, value]) => value)].join(" ");
	return [
		inspect(
			0,
			"MIKA",
			"SU53",
			"工場の作成エラー",
			"MIKA が工場の伝票を作成しようとした。失敗したオブジェクトと、要求された会社・活動を引き継ぐ。",
			"オブジェクト 会社 活動",
			fields,
			"開始権限を通過した後、会社 L001 の作成活動 01 で拒否された。",
		),
		execute(0, "同じ MIKA のまま工場 L001 の伝票照会 FB03 を検査する。"),
		execute(
			1,
			"親会社 H001 に切り替え、同じ担当者と同じ照会操作で差を観測する。",
		),
		inspect(
			2,
			"MIKA",
			"SU53",
			"親会社の照会エラー",
			"利用者から引き継いだ SU53 の記録を読み、今回拒否された値を報告する。",
			"オブジェクト 会社 活動",
			fields,
			"H001 の表示活動 03 が一組の権限にそろっていない。",
		),
		inspect(
			2,
			"MIKA",
			"SU56",
			"項目値を横取りしない",
			"表示活動 03 を含む権限と、会社 H001 を含む権限の識別子を順に報告する。",
			"表示を含む権限 親会社を含む権限",
			(_a, _c, b) =>
				[
					b.accounting.find((g) => g.activities.includes("03")).id,
					b.accounting.find((g) => g.companies.includes("H001")).id,
				].join(" "),
			"二つの権限の値を混ぜて H001 の表示を許可することはできない。",
		),
		execute(
			2,
			"別の担当者 REN が親会社 H001 で FB02 を起動する。どの検査まで進むか確かめる。",
		),
		inspect(
			3,
			"REN",
			"SU53",
			"起動時の拒否",
			"REN が拒否されたオブジェクトと取引コードを報告する。会社別の検査に入る前か後かも考えよ。",
			"オブジェクト 取引コード",
			fields,
			"REN は開始権限で止まった。この依頼について会社別の権限を検査した証拠はない。",
		),
		execute(
			3,
			"MIKA の親会社での変更操作 FB02 を検査する。照会の結果と比較する。",
		),
		inspect(
			4,
			"MIKA",
			"SU53",
			"失敗した受付を引き継ぐ",
			"別利用者の拒否と本人の後続成功がある。MIKA の直近の失敗について受付番号・操作・会社・活動を報告する。",
			"受付番号（3桁） 取引コード 会社 活動",
			(a, c) =>
				[
					String(a.number).padStart(3, "0"),
					a.transaction,
					...c.fields.map(([, v]) => v),
				].join(" "),
			"MIKA の受付003は H001 の表示拒否。後の成功を拒否の証跡として扱うと、引継票の活動番号が変わってしまう。",
		),
	];
}
