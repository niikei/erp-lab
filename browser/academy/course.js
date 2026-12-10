const $ = (id) => document.getElementById(id);
function element(tag, text) {
	const e = document.createElement(tag);
	e.textContent = text;
	return e;
}
function addButton(parent, text, fn) {
	const b = element("button", text);
	b.type = "button";
	b.onclick = fn;
	parent.append(b);
	return b;
}
function save() {
	if (active) saved.last = active.id;
	writeBook(saved);
}

const money = 600 + (saved.seed % 2900);
const annual = book.annual[saved.seed % book.annual.length];
const tracks = [];
function track(id, title, group, intro, steps, starter = [], partner) {
	tracks.push({ id, title, group, intro, steps, starter, partner });
}
const assignments = "実機を想定した当番",
	theory = "取引の判断・計算",
	postings = "工場の伝票実習",
	indexGroup = "英日辞典・引継ぎ",
	exams = "修了実技";
track(
	"fb01",
	"一枚の伝票 ─ FB01・FB03",
	assignments,
	"手数料の証憑から一般仕訳を起こす。",
	postingSteps(money),
	baseSeed,
);
track(
	"se16h",
	"明細照会 ─ SE16H・SQL",
	assignments,
	"同じ銀行手数料をデータから再発見する。",
	tableSteps(money),
	[...baseSeed, postFixture(money)],
);
track(
	"abap",
	"ABAP SQL の抽出",
	assignments,
	"ホスト変数を用いた明細の読み方を練習する。",
	abapSteps(money),
	[...baseSeed, postFixture(money)],
);
track(
	"authorization-desk",
	"BASIS 権限診断 ─ SU53・SU56",
	assignments,
	"工場の伝票を表示できる担当者が、親会社の照会を拒否された。利用者・取引・会社別活動を突き合わせる。",
	qasSteps(),
);
track(
	"application-jobs",
	"業務ジョブの結果照会 ─ F1240",
	assignments,
	"中断した工場集計と再実行の結果を調べる。",
	applicationJobSteps(),
);
track(
	"spool-delivery",
	"倉庫に紙が届かない ─ SP01",
	assignments,
	"朝の試算表を倉庫と経理に送り、ホストの受付、装置の完了、現場での受領を見分ける。",
	printShiftSteps(),
	["2026-07-01 OPEN capital 100000", "2026-07-31 FEE expense 600"],
);
track(
	"job-scheduling",
	"夜間の試算表を予約する ─ SM36・SM37",
	assignments,
	"二つの実行の開始条件・ログと、工場の帳簿から出した速報を経理へ引き継ぐ。",
	schedulingSteps(),
	["2026-07-01 OPEN capital 100000", "2026-07-31 FEE expense 600"],
);
track(
	"process-monitor",
	"BASIS 稼働監視 ─ SM51・SM50・SM66",
	assignments,
	"QAS の二台を巡回し、工場の月末処理がどこで動いていたかを調べます。",
	processGuideSteps(),
);
track(
	"triage",
	"障害の一次切り分け",
	assignments,
	"失敗ジョブから関連する証跡を特定する。",
	basisTriage(saved.seed),
);
track(
	"program",
	"検算プログラムを書く",
	assignments,
	"JavaScript の式を実行し、別の証憑でも動くかを調べる。",
	codingSteps(),
);
const payment = book.cases["payment-run"].events;
track(
	"basis",
	"支払障害 ─ BASIS と FI",
	assignments,
	"復元したバックアップは PLAN まで。原因・更新の範囲・外部受付を突き合わせる。",
	basisSteps(saved.seed),
	payment.slice(
		0,
		payment.findIndex((l) => l.includes(" RUN pay-run")),
	),
);
track(
	"bank",
	"銀行明細を取り込む",
	assignments,
	"二つの銀行 XML を照合し、Rust の取込処理を実行する。",
	bankSteps(),
	book.cases["bank-file-books"].events,
);
track(
	"bank-items",
	"銀行照合の訂正 ─ F1520",
	assignments,
	"40,000円の出金が二つある。振替参照で誤照合を見つけ、入金と手数料も照合する。",
	bankItemSteps(),
	[
		"2026-10-30 CAP capital 100000",
		"2026-10-30 INV ar-invoice CORAL SVC 2026-10-30 2026-11-20 30000",
		"2026-10-31 L22 pool-lend H001 SW-31 40000",
		"2026-10-31 L35 pool-lend H001 SW-32 40000",
		"2026-10-31 NOTICE bank-line DEBIT-32 OUT 40000",
		"2026-10-31 OLD reconcile NOTICE L22",
		"2026-10-31 RECEIPT cash CORAL 30000 INV",
		"2026-10-31 APPLY clear INV RECEIPT",
		"2026-10-31 FEE journal REM-61 2026-10-31 5100 D 300 1000 C 300",
		"2026-10-31 NET bank-line REM-61 IN 29700",
	],
);
track(
	"statement-desk",
	"財務諸表の比較 ─ F.01・F0708",
	assignments,
	"12月は当座借越、1月は銀行預金。どちらも勘定 1000 に記帳されている。二つの財務諸表と入金伝票を照合する。",
	statementLessonSteps(),
	[
		...book.cases["bank-presentation"].events,
		"2027-01-04 EST adjust MG BUYER WARRANTY 2027-01-04 5120 D 7500 2400 C 7500",
	],
);
track(
	"purchase-desk",
	"発注履歴の照合 ─ ME23N",
	assignments,
	"工場に十個の車輪が届いた。分けて届いた請求書と二枚の入庫伝票から、月末の GR/IR を説明する。",
	purchaseLessonSteps(),
	book.cases["partial-invoices"].events,
);
track(
	"balance-desk",
	"勘定残高の照合 ─ FAGLB03・F0707A",
	assignments,
	"12月の費用が二重に記帳された。翌年の二件の取消を、預金と費用の両方から確かめる。",
	balanceLessonSteps(),
	book.cases["negative-posting"].events,
);
track(
	"payment-review",
	"自動支払の照会 ─ F0770・F6782",
	assignments,
	"仕入先からの入金照会に答え、銀行の引落一件を元の請求までたどる。",
	paymentReviewSteps(),
	payment,
);
track(
	"partner-items",
	"月末の顧客照会 ─ FBL5N・FBL1N",
	assignments,
	"同じ金額の請求二枚と一件の入金。送金通知、消込と取消の順序を調べます。",
	partnerLessonSteps(),
	book.cases["partner-history"].events,
);
track(
	"transactions",
	"購買・売掛買掛の共通 T-code",
	assignments,
	"倉庫・仕入先・得意先からの証憑を同じ帳簿に入力し、誤消込を訂正します。",
	transferSteps(),
	[
		"2026-08-01 CAP capital 30000",
		"2026-08-01 A1 ar-invoice AO S1 2026-08-01 2026-08-31 2000",
		"2026-08-01 A2 ar-invoice AO S2 2026-08-01 2026-08-31 2000",
		"2026-08-02 FEE expense 300",
		"2026-08-02 DUP expense 300",
	],
);
track(
	"restore",
	"バックアップから実際に戻す",
	assignments,
	"月末の帳簿をバックアップし、別接続へ復元して欠落仕訳を回復する。",
	recoverySteps(),
	["2026-07-30 CAP capital 10000"],
);
track(
	"transport-organizer",
	"開発から届いた帳票 ─ SE09・SE10",
	assignments,
	"二人分の変更を一つの依頼にまとめ、検証機で工場の出資伝票を照合する。",
	transportOrganizerSteps(),
	[practiceStart],
);
track(
	"stms",
	"品質保証機の移送 ─ STMS",
	assignments,
	"DDIC定義とFIレポートを依存順に検証し、警告の根拠を引き継ぐ。",
	transportSteps(saved.seed),
	[...baseSeed, postFixture(money)],
);
track(
	"pool",
	"資金集中 ─ Cash pooling",
	assignments,
	"工場の子口座から余資を親会社に貸し付ける。二社の帳簿と銀行明細を突き合わせる。",
	poolSteps(saved.seed),
	poolOpening(100000 + 1000 * (saved.seed % 9)),
	{ starter: poolOpening(30000), asOf: "2026-10-31" },
);
track(
	"pool-return",
	"資金集中 ─ 同額二件からの返済",
	assignments,
	"原振替と返済通知を突き合わせ、同額の別契約との取違えを発見する。",
	poolReturnSteps(),
	book.pool_return.plant,
	{ starter: book.pool_return.hq, asOf: "2026-11-01" },
);
const glCase = book.cases["gl-clearing"].events;
track(
	"gl-items-desk",
	"元帳明細と自動消込 ─ F2217・F.13",
	assignments,
	"工場の車輪はすでに入庫し、請求書も届いた。月末に未消込のまま残った五行を調べる。",
	glLessonSteps(),
	glCase.slice(
		0,
		glCase.findIndex((s) => splitEvent(s).verb === "gl-clear"),
	),
);
const grirCase = book.cases["grir-maintenance"].events;
track(
	"grir-desk",
	"工場購買 ─ MR11・MR11SHOW",
	assignments,
	"同額の GR/IR 二件から仕入先回答の対象を特定し、整備・取消・遅延請求を追う。",
	grirLessonSteps(),
	grirCase.slice(
		0,
		grirCase.findIndex((line) => splitEvent(line).verb === "grir-confirm"),
	),
);
track(
	"pool-interest-desk",
	"資金集中 ─ 利率改定と親子の着金差",
	assignments,
	"会社間貸借の利息を検算し、月末計上と翌月の入出金を両社で照合する。",
	poolInterestSteps(),
	book.pool_interest.plant,
	{ starter: book.pool_interest.hq, asOf: "2026-09-02" },
);
track(
	"cash-position",
	"同じ35,000円はどの振込か ─ F5380",
	assignments,
	"銀行に届いた二件の引落と親会社の支払実行を照合し、明日の資金担当へ残高を引き継ぐ。",
	cashPositionSteps(),
	[],
	{
		starter: [
			"2026-10-30 CAPITAL capital 110000",
			"2026-11-01 PAY pool-lend L001 TOP-1101 35000 F111 PR-000001 2026-10-30 2026-11-01 RUN01 L001",
		],
		asOf: "2026-11-06",
	},
);
track(
	"bank-balances",
	"銀行の三つの残高 ─ F5175",
	assignments,
	"銀行から届く三日分の明細表を開き、工場の資金担当からの照会に答える。",
	bankBalanceSteps(),
);
track(
	"cash-forecast",
	"送ってよい余資はいくらか ─ F2332・F0735",
	assignments,
	"翌月の支払と未充当入金を調べ、会社に残す金額を親会社へ引き継ぐ。",
	cashForecastSteps(),
	book.cash_forecast,
);
track(
	"treasury-payment",
	"支払依頼から銀行引落へ ─ F111",
	assignments,
	"親会社の支払実行、引落、工場の着金を一件の資金移動について調べる。",
	treasuryPaymentSteps(),
	["2026-10-31 OPEN capital 20000"],
	{ starter: ["2026-10-31 OPEN capital 110000"], asOf: "2026-11-02" },
);
track(
	"transfer-evidence",
	"銀行振替 ─ 同額二件の着金照会",
	assignments,
	"工場向けの指図 TOP-1101 と TOP-1102 は各35,000円。両社の銀行通知を依頼ごとにたどる。",
	transferEvidenceSteps(),
	["2026-10-31 OPEN capital 20000"],
	{ starter: ["2026-10-31 OPEN capital 110000"], asOf: "2026-11-02" },
);
for (const [key, s] of Object.entries(book.seminars)) {
	track(
		"study-" + key,
		s.title,
		theory,
		"当直中に届いた問い合わせ。操作手帳にはこの判断の前提と計算方法があります。",
		s.cards.map((c) => ({
			...exact(
				c.section,
				c.question,
				"判断・数値・指定語",
				c.answer,
				c.explanation,
			),
			page: c.page,
		})),
	);
}
for (const [key, c] of Object.entries(book.cases)) {
	track(
		key,
		c.title,
		postings,
		"この帳簿だけで作業します。番号・日付を記した証憑を処理し、最後に残高を検算します。",
		scenarioSteps(key, c),
		c.starter,
	);
}
function lexCard(group, e, i, pool) {
	let q, answer, describe, explain;
	if (group === "terms") {
		q = e.definition_ja + "\n" + e.example_ja;
		answer = e.english;
		describe = (x) => x.english;
		explain =
			e.english +
			"（" +
			e.japanese +
			"）\n" +
			e.definition +
			"\n" +
			e.example_en +
			"\n" +
			e.example_ja;
	}
	if (group === "apps") {
		q = e.japanese + "。" + e.evidence_ja;
		describe = (x) => x.key.toUpperCase() + "　" + x.english;
		answer = describe(e);
		explain = answer + "\n" + e.evidence_ja + "\n" + e.lab_ja;
	}
	if (group === "cases") {
		q = e.symptom_ja + "。何を調べて切り分けますか。";
		describe = (x) => x.evidence_ja.join(" ");
		answer = describe(e);
		explain = e.english + "\n" + e.decision_ja;
	}
	if (group === "dialogues") {
		q =
			e.turns[0].role_en +
			"　“" +
			e.turns[0].en +
			"”\n" +
			e.turns[0].ja +
			"\nこの連絡に続く応答はどれか。";
		describe = (x) => x.turns[1].en;
		answer = describe(e);
		explain =
			e.turns
				.map((t) => t.role_en + "　" + t.en + "\n" + t.role_ja + "　" + t.ja)
				.join("\n\n") +
			"\n" +
			(e.system_messages || [])
				.map((m) => [m.code, m.en, m.ja].filter(Boolean).join("　"))
				.join("\n");
	}
	const options = [answer];
	const candidates = [
		...pool.filter(
			(x) =>
				x !== e &&
				((e.domain && x.domain === e.domain) || (e.area && x.area === e.area)),
		),
		...pool.slice(i + 1),
		...pool.slice(0, i),
	];
	for (const x of candidates) {
		const o = describe(x);
		if (!options.includes(o)) options.push(o);
		if (options.length === 4) break;
	}
	const slot = (i * 7 + saved.seed) % options.length;
	[options[0], options[slot]] = [options[slot], options[0]];
	const station = step(
		group === "terms"
			? "用語で答える"
			: group === "apps"
				? "照会先を選ぶ"
				: "調査と応答",
		q,
		"番号または回答",
		explain,
		(raw) => {
			const choice = /^[1-4]$/.test(raw.trim())
				? options[Number(raw) - 1]
				: raw;
			must(
				canon(choice) === canon(answer),
				"もう一度、対象と操作を照合してください。手帳に解説があります。",
			);
			return { message: explain };
		},
	);
	station.options = options;
	return station;
}
for (const [group, label] of [
	["terms", "英和用語"],
	["cases", "症状からの切り分け"],
	["apps", "T-code と Fiori アプリ"],
	["dialogues", "現場の英日会話"],
]) {
	// Saved shifts use these source positions. Append new cards to each group.
	const entries = book.dictionary[group];
	for (let i = 0; i < entries.length; i += 10) {
		const chunk = entries.slice(i, i + 10);
		track(
			group + "-" + i,
			label + " " + (i + 1) + "–" + (i + chunk.length),
			indexGroup,
			"証憑や発言から思い出して答える。正解後に英語と日本語を照合できます。",
			chunk.map((e, j) => lexCard(group, e, i + j, entries)),
		);
	}
}
for (const [id, c] of [
	["monthly", book.monthly],
	["annual", annual],
]) {
	track(
		id,
		c.title,
		exams,
		"仕訳を自由入力し、自分の帳簿で検算します。元の引継残高は組み込み済みです。",
		[
			step(
				"証憑に沿って決算する",
				examEvidence(c),
				"POST 日付 任意ID 操作 引数 ／ CHECK で提出",
				"例 POST 2026-10-02 FIX-FEE reverse FEE-82。日付は証憑の転記日。参照される入力伝票には自分で付けたIDを使う。HELP で業務コマンド、REPORT YYYY-MM-DD balance で残高、EXPORT で SQLite を保存。RESTORE START はこの試験の練習帳簿を初期状態へ戻す。",
				(raw, env) => {
					if (canon(raw) === "CHECK") {
						const marks = examGrade(env.db, c);
						const misses = marks.filter((r) => !r[1]).map((r) => r[0]);
						must(!misses.length, "再照会する項目　" + misses.join("、"));
						return {
							message:
								"取引日ごとの元帳、参照、現物、未消込と締めが一致しました。",
						};
					}
					if (canon(raw) === "RESTORE START")
						return {
							resetExam: true,
							stay: true,
							message: "試験開始時の帳簿に戻しました。",
						};
					must(
						/^POST\s/i.test(raw),
						"POST で一伝票を入力し、CHECK で採点します。",
					);
					const line = tokens(raw).slice(1).join(" ");
					must(
						/^\d{4}-\d\d-\d\d \S+ \S+/.test(line),
						"日付・ID・操作を指定してください。",
					);
					return {
						event: line,
						stay: true,
						showDoc: tokens(line)[1],
						message: "試験帳簿に受け付けました。",
					};
				},
			),
		],
		c.starter,
	);
}
let active = null,
	record = null,
	db = null,
	peer = null,
	busy = false;
// Merge other stations before writing. A command typed against an older draft
// must be reviewed against the new screen instead of being silently replayed.
function sourceVoucher(state) {
	return state.records.fb01?.events?.find((e) => e.line)?.line;
}
function changedStation(latest) {
	return (
		active &&
		(JSON.stringify(latest.records[active.id]) !== JSON.stringify(record) ||
			(["abap", "se16h"].includes(active.id) &&
				sourceVoucher(saved) !== sourceVoucher(latest)))
	);
}
function refreshBook(checkActive = false) {
	const latest = readBook();
	if (!latest) return true;
	if (latest.generation !== saved.generation) {
		location.reload();
		return false;
	}
	const changed = changedStation(latest);
	saved.records = latest.records;
	saved.last = latest.last;
	if (active) record = saved.records[active.id] ??= { i: 0, events: [] };
	if (changed && checkActive) {
		const typed = $("cmd").value;
		rehydrate();
		render();
		if (!$("line").hidden) {
			$("cmd").value = typed;
			$("cmd").select();
		}
		$("feedback").textContent =
			"別のタブでこの当番が更新されました。最新の帳簿と作業を確認してから入力してください。";
		storageStatus();
		return false;
	}
	return true;
}
async function withBook(action, checkActive = false) {
	if (busy) return;
	busy = true;
	$("station").setAttribute("aria-busy", "true");
	try {
		return await exclusiveBook(() => {
			if (refreshBook(checkActive)) return action();
		});
	} finally {
		busy = false;
		$("station").setAttribute("aria-busy", "false");
	}
}
function progress(t) {
	const r = saved.records[t.id];
	return Math.max(
		0,
		Math.min(r?.i || 0, t.steps.length) - (r?.review?.length || 0),
	);
}
function recallTrack() {
	return active && [theory, indexGroup].includes(active.group);
}
function flagReview() {
	if (!recallTrack() || record.i >= active.steps.length || $("line").hidden)
		return;
	record.review ??= [];
	if (!record.review.includes(record.i)) {
		record.review.push(record.i);
		save();
		meter();
	}
}
function currentStep() {
	if (record.i < active.steps.length) return active.steps[record.i];
	const ix = record.review?.[0];
	if (ix === undefined) return null;
	const s = active.steps[ix];
	if (!s.options) return s;
	const opts = [...s.options.slice(1), s.options[0]];
	return {
		...s,
		options: opts,
		check: (raw) =>
			s.check(/^[1-4]$/.test(raw.trim()) ? opts[Number(raw) - 1] : raw),
	};
}
function total() {
	let n = 0,
		done = 0;
	for (const t of tracks) {
		n += t.steps.length;
		done += progress(t);
	}
	return { n, done };
}
function meter() {
	const { done, n } = total();
	$("overall").textContent =
		(done === n ? "修了　／　" : "当直手帳　／　") + done + " / " + n + " 課題";
	$("meter").max = n;
	$("meter").value = done;
}
// Lead the learner from a first voucher into the manufacturing month before
// alternating technical duties, clinical cases and the final closing shifts.
const firstRoute = [
	"fb01",
	"study-foundations",
	"month-one",
	"study-casebook",
	"se16h",
	"abap",
	"transactions",
	"month-two",
	"study-finance-desk",
	"program",
	"payment-run",
	"payment-review",
	"pool",
	"pool-return",
	"basis",
	"triage",
	"restore",
	"stms",
];
function nextTrack() {
	const ordered = [
		...firstRoute.map((id) => tracks.find((t) => t.id === id)),
		...tracks,
	];
	return ordered.find((t) => progress(t) < t.steps.length);
}
function resume() {
	if (busy || !refreshBook()) return;
	const last = tracks.find(
		(t) => t.id === saved.last && progress(t) < t.steps.length,
	);
	const t = last || nextTrack();
	if (t) beginTrack(t);
}
function home(focus = true) {
	if (busy || !refreshBook()) return;
	guidedShift = false;
	markNavigation("course");
	const last = active?.id || saved.last;
	active = null;
	document.body.classList.remove("on-duty");
	db?.free();
	db = null;
	peer?.free();
	peer = null;
	$("dispatch").hidden = false;
	$("station").hidden = true;
	const root = $("chapters");
	root.replaceChildren();
	for (const group of [assignments, theory, postings, indexGroup, exams]) {
		const list = tracks.filter((t) => t.group === group),
			det = element("details", "");
		det.className = "group";
		det.open =
			group === (tracks.find((t) => t.id === last)?.group || assignments);
		det.append(element("summary", ""));
		root.append(det);
		for (const t of list) {
			const b = addButton(det, "", () => openTrack(t));
			b.dataset.track = t.id;
		}
	}
	refreshHomeCounts(last);
	if (focus) {
		if (last) {
			root.querySelector('[data-track="' + last + '"]')?.focus();
		} else {
			$("resume").focus();
		}
	}
}
function refreshHomeCounts(last) {
	meter();
	const target =
		tracks.find((t) => t.id === last && progress(t) < t.steps.length) ||
		nextTrack();
	$("resume").hidden = !target;
	if (target) {
		$("resume-task").textContent = "次の当番　" + target.title;
		$("resume").textContent = saved.last ? "当直を続ける　↵" : "初日に出勤　↵";
	} else
		$("resume-task").textContent =
			"全課程を修了しました。配属先から再練習できます。";
	for (const det of $("chapters").children) {
		const buttons = Array.from(det.querySelectorAll("[data-track]"));
		let group,
			done = 0;
		for (const button of buttons) {
			const t = trackMap.get(button.dataset.track),
				n = progress(t);
			group = t.group;
			if (n === t.steps.length) done++;
			const label = t.title + "　" + n + "/" + t.steps.length;
			if (button.textContent !== label) button.textContent = label;
			button.classList.toggle("done", n === t.steps.length);
		}
		det.querySelector("summary").textContent =
			group + "　" + done + " / " + buttons.length + " 当番";
	}
}
const trackMap = new Map(tracks.map((t) => [t.id, t]));
window.addEventListener("storage", (event) => {
	if (event.key !== saveKey || busy || !Ledger) return;
	const latest = readBook();
	if (!latest) return;
	if (latest.generation !== saved.generation) {
		location.reload();
		return;
	}
	if (active) {
		if (changedStation(latest))
			$("storage").textContent = "同じ当番の帳簿が別のタブで更新されました。";
	} else {
		saved.records = latest.records;
		saved.last = latest.last;
		refreshHomeCounts(saved.last);
	}
});
function rehydrate() {
	db?.free();
	peer?.free();
	peer = active.partner ? openLedger(active.partner.starter, "H001") : null;
	const actual = sourceVoucher(saved);
	db = openLedger(
		actual && ["abap", "se16h"].includes(active.id)
			? [...baseSeed, actual]
			: active.starter,
	);
	if (active.id === "bank-balances" && !record.restored)
		for (const file of book.bank_balances)
			db.change("/api/bank-file", JSON.stringify({ ...file, commit: true }));
	if (active.id === "cash-position")
		peer.change(
			"/api/bank-file",
			JSON.stringify({
				day: "2026-11-02",
				xml: book.transfer_statements.H001,
				commit: true,
			}),
		);
	if (record.restored && record.backup) {
		db.free();
		db = Ledger.from_file(decodedBytes(record.backup.data));
		db.training_tables();
	}
	for (const e of record.events) {
		if (e.xml) importFile(e.xml, e.day);
		else (e.company === "HQ" ? peer : db).replay(e.line);
	}
}
function importFile(name, recordedDay = "2026-06-03") {
	return db.change(
		"/api/bank-file",
		JSON.stringify({ day: recordedDay, xml: book.xml[name], commit: true }),
	);
}
function openTrack(t) {
	if (!busy && refreshBook()) beginTrack(t);
}
function beginTrack(t) {
	markNavigation(guidedShift ? "guide" : "course");
	$("home").textContent = guidedShift ? "← 業務別ガイド　Esc" : "← 配属先　Esc";
	document.body.classList.add("on-duty");
	active = t;
	record = saved.records[t.id] ??= { i: 0, events: [] };
	saved.last = t.id;
	$("station").setAttribute("aria-busy", "false");
	exclusiveBook(() => {
		const latest = readBook() || saved;
		if (latest.generation !== saved.generation || active !== t) return;
		latest.records[t.id] ??= { i: 0, events: [] };
		latest.last = t.id;
		writeBook(latest);
	}).catch((e) => {
		$("storage").textContent = String(e);
	});
	$("dispatch").hidden = true;
	$("station").hidden = false;
	$("area").textContent = t.group;
	$("intro").textContent = t.intro;
	try {
		rehydrate();
		render();
	} catch (e) {
		$("feedback").textContent = String(e);
		$("home").focus();
	}
}
function drawGrid(grid, target = $("screen")) {
	if (!grid) return;
	const table = element("table", "");
	const header = table.createTHead().insertRow();
	for (const v of grid.columns) header.append(element("th", v));
	const body = table.createTBody();
	for (const row of grid.rows) {
		const tr = body.insertRow();
		for (const v of row) tr.append(element("td", v ?? "NULL"));
	}
	target.append(table);
}
function result(text, grid) {
	$("screen").replaceChildren();
	if (text) $("screen").append(element("p", text));
	drawGrid(grid);
}
function journalEntry(ledger, doc, asOf) {
	return JSON.parse(
		ledger.query(
			"/api/journal-entry",
			new URLSearchParams({ id: doc, day: asOf }).toString(),
		),
	);
}
function drawJournalEntry(target, entry) {
	const { company, year, number, reference, documentDate, postingDate, kind } =
		entry.header;
	const sheet = element("div", "");
	sheet.className = "fi-entry";
	const meta = element("div", "");
	meta.className = "fi-entry-header";
	for (const [label, value] of [
		["会社", company],
		["会計年度", year],
		["伝票番号", number],
		["伝票日付", documentDate],
		["転記日", postingDate],
		["参照", reference],
	]) {
		const pair = element("div", "");
		pair.append(element("span", label), " ", element("b", value));
		meta.append(pair);
	}
	sheet.append(meta);
	if (kind === "negative-reverse")
		sheet.append(
			element("p", "マイナス転記。元伝票と同じ側の取引高を減額する。"),
		);
	const table = element("table", "");
	table.createCaption().textContent = "仕訳明細　元帳 0L・JPY";
	const heading = table.createTHead().insertRow();
	for (const title of ["明細・G/L 勘定", "取引高", "借方−貸方 (HSL)"])
		heading.append(element("th", title));
	const body = table.createTBody();
	for (const [ordinal, account, name, debit, credit, signed] of entry.items
		.rows) {
		const row = body.insertRow();
		const label = row.insertCell();
		label.append(element("b", ordinal + "　" + account), element("span", name));
		const debitSide = debit !== "0";
		row
			.insertCell()
			.append(
				element("span", debitSide ? "借方" : "貸方"),
				displayYen(debitSide ? debit : credit),
			);
		const net = row.insertCell();
		const netLabel = element("span", "借方−貸方");
		netLabel.className = "fi-mobile-label";
		netLabel.setAttribute("aria-hidden", "true");
		net.append(netLabel, displayYen(signed));
	}
	sheet.append(table);
	target.append(sheet);
}

function captureDoc(id, ledger = db) {
	return sql(
		ledger,
		"SELECT RACCT,HSL,RHCUR FROM ACDOCA WHERE LAB_ID='" +
			id.replaceAll("'", "''") +
			"' ORDER BY DOCLN",
	);
}
function render() {
	$("voucher-editor").replaceChildren();
	$("voucher-editor").hidden = true;
	$("receipt-seal").hidden = true;
	const current = currentStep();
	const coach = $("step-coach");
	coach.replaceChildren();
	coach.hidden = !guidedShift || !current;
	$("buttons").replaceChildren();
	$("feedback").textContent = "";
	$("notebook").open = false;
	$("name").textContent = active.title;
	$("position").textContent =
		record.i >= active.steps.length && current
			? "再確認　残り " + record.review.length + " 件"
			: "作業 " +
				Math.min(record.i + 1, active.steps.length) +
				" / " +
				active.steps.length;
	if (!current) {
		$("receipt-seal").textContent = "当番修了";
		$("receipt-seal").hidden = false;
		$("ticket").textContent = "この当番の引継ぎが完了しました。";
		$("line").hidden = true;
		$("notebook").hidden = true;
		const complete = total().done === total().n;
		result(
			complete
				? "全課程修了。工場経理と運用の引継ぎが完了しました。"
				: "この当番は修了です。別の配属先でも経験を積めます。",
		);
		const next = guidedShift ? nextGuidedWork(active.id) : nextTrack();
		if (next)
			addButton($("buttons"), "次の当番へ　" + next.title + "　↵", () =>
				guidedShift ? startGuidedWork(next) : openTrack(next),
			).focus();
		const homeButton = addButton(
			$("buttons"),
			guidedShift ? "業務別ガイドへ" : "配属先へ",
			leaveStation,
		);
		if (!next) homeButton.focus();
		addButton($("buttons"), "この当番をもう一度練習", () =>
			withBook(() => {
				record.i = 0;
				delete record.jobInputs;
				delete record.positionProfile;
				record.events = [];
				record.review = [];
				delete record.draft;
				delete record.backup;
				delete record.restored;
				record.last = null;
				save();
				rehydrate();
				render();
			}, true),
		);
		if (peer) {
			bankEvidenceButtons();
			addButton($("buttons"), "工場の SQLite を保存", () =>
				download(db, "pool-PLANT"),
			);
			addButton($("buttons"), "親会社の SQLite を保存", () =>
				download(peer, "pool-HQ"),
			);
		}
		if (active.group === exams)
			addButton($("buttons"), "提出した SQLite を保存", () => download());
		meter();
		return;
	}
	$("ticket").textContent = current.brief;
	if (active.group !== indexGroup && active.group !== theory)
		linkTerms($("ticket"));
	$("work-title").textContent = current.title;
	$("label").textContent = current.prompt;
	$("notes").textContent = current.notes;
	linkTerms($("notes"));
	$("field-library").replaceChildren();
	if (current.page) paper(current.page, false);
	$("notebook").hidden = false;
	$("line").hidden = false;
	$("cmd").value = "";
	result(record.last?.message || "", record.last?.grid);
	for (const [i, opt] of (current.options || []).entries())
		addButton($("buttons"), i + 1 + "　" + opt, () => submit(String(i + 1)));
	if (peer) bankEvidenceButtons();
	if (active.id === "fb01" && (record.i === 1 || record.i === 2))
		courseVoucherEditor(record.i);
	if (current.interestDesk) interestCourseDesk(current.interestDesk);
	if (current.qas) qasLessonView(current.qas);
	if (current.printShift) printShiftDesk(db, record.jobInputs || []);
	if (current.scheduleLesson) {
		const jobs = scheduledState(
			lessonJobState(record.jobInputs || [], db),
		).jobs;
		showJobMonitor(
			$("screen"),
			[...jobs.values()].reverse().map(scheduledMonitorRun),
		);
	}
	if (current.cashForecastStage !== undefined)
		cashForecastLessonDesk($("screen"), db, current.cashForecastStage);
	if (current.positionDay)
		cashPositionDesk(
			$("screen"),
			() => peer,
			current.positionDay,
			record.positionProfile?.id || "EOD",
			current.positionAction,
			cashProfiles(record.positionProfile ? [record.positionProfile] : []),
		);
	if (current.positionProfileEditor) profileEditor($("screen"));
	if (current.bankBalanceDay)
		bankBalanceDesk(
			$("screen"),
			() => db,
			"2026-11-04",
			current.bankBalanceDay,
		);
	if (current.applicationJobs) applicationJobsDesk($("screen"));
	if (current.processView)
		processDesk($("screen"), current.processView, current.instance);
	if (current.glTask)
		glLessonView(current.glTask, current.glTask.posting ? "F.13" : "F2217", []);
	if (current.grir) grirLessonView(current.grir);
	if (current.periodScope) showPeriodLesson(current.periodScope);
	if (current.reviewDesk) showReviewLesson(current.reviewDesk);
	if (current.statementDesk) showStatementLesson("F0708", []);
	if (current.purchaseDesk) showPurchaseLesson([]);
	if (current.balanceDesk) showBalanceLesson("FAGLB03", []);
	if (current.paymentDesk) showPaymentLesson(current.paymentDesk, []);
	if (current.partnerCode) showPartnerLesson(current.partnerCode, []);
	if (active.id === "bank-items" && current.bankItem)
		courseBankWorklist(current.bankItem);
	else {
		if (current.contractDay) {
			const history = [
				{
					...defaultPoolTerms,
					ref: "OCT-26",
					from: "2026-10-01",
					to: "2026-10-31",
					rev: 1,
					changedAt: "2026-09-30T02:15:00Z",
				},
			];
			showPoolRegister(
				$("screen"),
				current.contractDay,
				history,
				async (data, expected) => {
					const row = nextPoolRevision(history, data, expected);
					await submit(
						[
							"F3266A",
							row.ref,
							row.from,
							row.to,
							row.direction,
							row.target,
							row.minimum,
							row.maximum,
						].join(" "),
					);
					return null;
				},
			);
		}
		if (current.evidenceDay) {
			const pane = element("section", "");
			$("screen").replaceChildren(pane);
			transferEvidencePanel(
				pane,
				evidenceInstruction,
				current.evidenceDay,
				(asOf) => [
					[
						"H001",
						transferEvidenceItems(peer, asOf, evidenceInstruction, "H001"),
					],
					[
						"L001",
						transferEvidenceItems(db, asOf, evidenceInstruction, "L001"),
					],
				],
			);
		}
		if (current.transferDay) {
			$("screen").replaceChildren();
			transferRequestForm(
				$("screen"),
				{ payer: "L001", day: current.transferDay, amount: "" },
				(v) => submit(["F0691", v.ref, v.day, v.payer, v.amount].join(" ")),
			);
		}
		if (current.proposalDay)
			showCashProposal($("screen"), current.proposalDay, (day, terms) =>
				readCashProposal(db, peer, day, terms),
			);
		if (current.jobMonitor)
			showJobMonitor($("screen"), basisLogbook(saved.seed).runs);
		$("cmd").focus();
	}
	if (guidedShift) renderStepCoach(current);
	meter();
}
function courseBankWorklist(item) {
	const pane = element("div", "");
	$("screen").replaceChildren(pane);
	openBankWorklist(pane, "2026-11-01", item, submit);
}
function paper(page, show) {
	const pane = $("field-library");
	pane.replaceChildren();
	const b = addButton(
		pane,
		"現場資料 " + page + " 頁" + (show ? " を閉じる" : " を参照"),
		() => paper(page, !show),
	);
	if (show) {
		const hybrid =
			page ===
			book.seminars.architecture.cards.find(
				(c) => c.section === "利用者 PC からクラウドと社内 DB へ",
			).page;
		if (hybrid || page === book.seminars.architecture.cards[0].page) {
			const figure = element("figure", "");
			figure.className = "architecture-diagram";
			figure.append(
				$(hybrid ? "hybrid-diagram" : "architecture-diagram").content.cloneNode(
					true,
				),
			);
			const caption = element(
				"figcaption",
				hybrid
					? "実線は業務・サポートの要求、破線は認証の信頼関係。"
					: "実線は照会要求、破線はグループログオン時の問い合わせ。",
			);
			const link = element("a", "構成図を大きく開く");
			link.href =
				"https://niikei.github.io/erp-lab/figures/" +
				(hybrid ? "sap-hybrid-landscape.svg" : "sap-architecture.svg");
			link.target = "_blank";
			link.rel = "noopener";
			caption.append("　", link);
			figure.append(caption);
			pane.append(figure);
		}
		pane.append(element("pre", book.pages[page - 1]));
		if (page > 1) addButton(pane, "← 前頁", () => paper(page - 1, true));
		if (page < book.pages.length)
			addButton(pane, "次頁 →", () => paper(page + 1, true));
	}
	return b;
}
function download(ledger = db, name = active.id) {
	const url = URL.createObjectURL(
		new Blob([ledger.snapshot()], { type: "application/vnd.sqlite3" }),
	);
	const a = element("a", "");
	a.href = url;
	a.download = name + ".db";
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function showPoolBank(company, asOf) {
	return renderBankEvidence(
		$("screen"),
		company === "HQ" ? peer : db,
		company,
		asOf,
	);
}
function renderBankEvidence(target, ledger, company, asOf) {
	must(calendarDate(asOf), "基準日を YYYY-MM-DD で入力してください。");
	target.dataset.asOf = asOf;
	const rows = report(ledger, asOf, "bank-evidence").rows;
	let bank = 0n,
		bookTotal = 0n,
		unmatched = 0;
	for (const [, side, , , amount, match] of rows) {
		if (side === "bank") bank += BigInt(amount);
		else bookTotal += BigInt(amount);
		if (!match) unmatched++;
	}
	const yen = (v) => v.toLocaleString("ja-JP") + "円";
	target.replaceChildren(
		element("p", company + "　" + asOf + "　銀行照合表（JPY）"),
	);
	const totals = element("dl", "");
	totals.className = "bank-totals";
	const statements = groupBankStatements(report(ledger, asOf, "bank-files"));
	const latest = statements.at(-1);
	let figures;
	if (latest) {
		const trial = report(ledger, latest.closing_day, "trial").rows.find(
			(row) => row[0] === "1000",
		);
		const closingBook = trial ? BigInt(trial[4]) - BigInt(trial[5]) : 0n;
		const closingBank = BigInt(latest.closing_JPY);
		target.append(
			element(
				"p",
				"直近の取込明細表 " +
					latest.statement_id +
					"　期末 " +
					latest.closing_day +
					"　取込 " +
					latest.imported,
			),
		);
		figures = [
			["銀行期末残高", yen(closingBank)],
			["同日帳簿残高", yen(closingBook)],
			["期末差額（銀行−帳簿）", yen(closingBank - closingBook)],
		];
	} else if (!rows.some((row) => row[1] === "bank"))
		figures = [
			["銀行期末残高", "未確認"],
			["帳簿預金計", yen(bookTotal)],
			["期末差額（銀行−帳簿）", "算定できません"],
		];
	else
		figures = [
			["銀行明細計", yen(bank)],
			["帳簿預金計", yen(bookTotal)],
			["登録済み増減の差額（銀行−帳簿）", yen(bank - bookTotal)],
		];
	figures.push(["未照合", unmatched + " 行"]);
	for (const [label, value] of figures) {
		const item = element("div", "");
		item.append(element("dt", label), element("dd", value));
		totals.append(item);
	}
	const pane = element("div", "");
	pane.className = "bank-table";
	pane.tabIndex = 0;
	pane.setAttribute("role", "region");
	pane.setAttribute("aria-label", company + " の銀行照合表");
	target.append(totals);
	if (latest) target.append(element("p", "下表と未照合行数の基準日　" + asOf));
	target.append(pane);
	if (rows.length && !rows.some((r) => r[1] === "bank"))
		pane.append(
			element(
				"p",
				"この基準日までの銀行明細はまだ登録されていません。銀行の期末残高は未確認です。",
			),
		);
	if (!rows.length)
		pane.append(element("p", "この基準日までの明細・仕訳はありません。"));
	else
		drawGrid(
			{
				columns: [
					"記帳日",
					"出所",
					"伝票ID",
					"参照番号",
					"入出金 JPY",
					"照合伝票",
				],
				rows: rows.map(([date, side, doc, ref, amount, match]) => [
					date,
					side === "bank" ? "銀行明細" : "帳簿",
					doc,
					ref || "—",
					BigInt(amount).toLocaleString("ja-JP"),
					match || "未照合",
				]),
			},
			pane,
		);
	if (target.id === "company-output")
		addButton(target, "日末の銀行明細を調べる", () =>
			runCompany(
				"F6388 " +
					asOf +
					(latest &&
					Date.parse(asOf) - Date.parse(latest.closing_day) < 14 * 86400000
						? " " + latest.closing_day
						: ""),
			),
		);
	if (target.id === "company-output")
		addButton(target, "銀行明細の照合処理を開く", () =>
			runCompany("F1520 " + asOf),
		);
	return pane;
}
function bankEvidenceButtons() {
	for (const [company, label] of [
		["PLANT", "工場"],
		["HQ", "親会社"],
	])
		addButton($("buttons"), label + "の銀行照合表", () =>
			showPoolBank(company, active.partner.asOf).focus(),
		);
}
function guide() {
	const map = Object.entries(operations)
		.map(([code, [label, sig]]) => code + " " + sig + "　／　" + label)
		.join("\n");
	result(
		"REPORT YYYY-MM-DD balance / income / open / trial / grir / audit\nSELECT …　現在の帳簿で SQLite を実行\nEXPORT　練習帳簿を書き出す\n?　今の作業の解説\n\n" +
			map +
			(peer
				? "\nPLANT REPORT / HQ REPORT　法人別残高\nBANK PLANT YYYY-MM-DD / BANK HQ YYYY-MM-DD　基準日の銀行照合表\nPLANT EXPORT / HQ EXPORT　各帳簿を保存"
				: "") +
			"\n\n" +
			Object.entries(alias)
				.map(([k, v]) => k + " → " + v)
				.join("　"),
	);
}
function submit(raw) {
	if (!active || !raw.trim() || !currentStep()) return;
	return withBook(() => runCommand(raw), true);
}
async function runCommand(raw) {
	const cur = currentStep(),
		cmd = canon(raw);
	$("feedback").textContent = "";
	try {
		if (cur.processView && instanceCodes.includes(cmd.split(" ")[0])) {
			const [code, requested, ...rest] = cmd.split(" ");
			const instance = qasInstances.find((i) => canon(i) === requested);
			must(
				!rest.length && (!requested || (code === "SM50" && instance)),
				"SM50 の後に一覧のインスタンス名を入力してください。",
			);
			processDesk($("screen"), code, instance);
			$("cmd").value = "";
			return;
		}
		if (cur.glTask) {
			const [first, ...arg] = tokens(raw.normalize("NFKC"));
			const name = first.toUpperCase().replace(/^\/N/, "");
			if (glListCodes.includes(name) || name === "F.13") {
				glLessonView(cur.glTask, name, arg);
				$("cmd").value = "";
				$("cmd").focus();
				return;
			}
		}
		if (cur.grir && /^(?:MR11|MR11SHOW)(?:\s|$)/.test(cmd)) {
			const [mode, id, date, ...more] = tokens(cmd);
			must(
				!more.length && (!date || calendarDate(date)),
				"取引コード 対象 [基準日] と入力してください。",
			);
			const scope = { ...cur.grir, day: date || cur.grir.day };
			if (scope.day !== cur.grir.day) scope.action = "inspect";
			grirLessonView(scope, mode, id || "");
			$("cmd").value = "";
			$("cmd").focus();
			return;
		}
		if (cur.qas && /^(?:SU53|SU56|ZFI_AUTH)(?:\s|$)/.test(cmd)) {
			const [view, user = cur.qas.user, ...params] = tokens(cmd);
			must(
				qasUsers.includes(user),
				"担当者 MIKA・REN・AKI のいずれかを選んでください。",
			);
			if (!params.length) {
				qasLessonView(cur.qas, view, user);
				$("cmd").value = "";
				$("cmd").focus();
				return;
			}
		}
		if (active.id === "pool-interest-desk" && /^ZPOOL_INT(?:\s|$)/.test(cmd)) {
			const [
				,
				company = cur.interestDesk?.company || "PLANT",
				asOf = cur.interestDesk?.day || "2026-09-01",
				...more
			] = tokens(cmd);
			must(
				["PLANT", "HQ"].includes(company) && calendarDate(asOf) && !more.length,
				"ZPOOL_INT PLANT または HQ に基準日を続けてください。",
			);
			const task = cur.interestDesk;
			interestCourseDesk({
				company,
				day: asOf,
				action:
					task?.company === company && task.day === asOf
						? task.action
						: "inquire",
			});
			$("cmd").value = "";
			$("cmd").focus();
			return;
		}
		if (cmd === "HELP") {
			guide();
			return;
		}
		if (cmd === "?") {
			flagReview();
			$("notebook").open = true;
			result(cur.notes);
			return;
		}
		if (cmd.startsWith("LOG ") && active.id === "triage") {
			const target = active.steps.slice(0, Math.min(5, record.i)).find(
				(s) =>
					s.check &&
					s.title.endsWith(
						{
							SM37: "ジョブ",
							ST22: "ダンプ",
							SM13: "更新要求",
							SM21: "システムログ",
							SM12: "ロック所有者",
						}[cmd.slice(4)] || "---",
					),
			);
			must(target, "先に該当ログを調べてください。");
			if (cmd === "LOG SM37")
				showJobMonitor($("screen"), basisLogbook(saved.seed).runs);
			else result("", target.check(cmd.slice(4)).grid);
			return;
		}
		if (
			peer &&
			["HQ REPORT", "PLANT REPORT", "HQ EXPORT", "PLANT EXPORT"].includes(cmd)
		) {
			const [company, action] = cmd.split(" "),
				ledger = company === "HQ" ? peer : db;
			if (action === "REPORT")
				result(company, report(ledger, active.partner.asOf, "balance"));
			else download(ledger, "pool-" + company);
			return;
		}
		if (
			peer &&
			/^LOANS (PLANT|HQ) \d{4}-\d{2}-\d{2}$/.test(cmd) &&
			!cur.prompt.startsWith("LOANS ")
		) {
			const [, company, asOf] = cmd.split(" ");
			result(company, report(company === "HQ" ? peer : db, asOf, "pool-loans"));
			return;
		}
		if (active.id === "journal-review" && /^(?:\/N)?F2293(?:\s|$)/.test(cmd)) {
			const [
				,
				posting = cur.periodScope?.posting ||
					cur.reviewDesk?.day ||
					"2026-07-31",
				asOf = cur.periodScope?.asOf || cur.reviewDesk?.day || "2026-08-01",
				...rest
			] = tokens(cmd);
			must(
				!rest.length && calendarDate(posting) && calendarDate(asOf),
				"F2293 転記日 照会の基準日 の順に入力してください。",
			);
			showPeriodLesson({ posting, asOf });
			$("cmd").value = "";
			$("cmd").focus();
			return;
		}
		if (
			active.id === "journal-review" &&
			["F2547A", "F2728", "F2729"].includes(cmd)
		) {
			showReviewLesson({
				...cur.reviewDesk,
				code: cmd,
				day: cur.reviewDesk?.day || "2026-08-01",
			});
			$("cmd").value = "";
			$("cmd").focus();
			return;
		}
		if (cur.statementDesk) {
			const [code, ...args] = tokens(cmd.replace(/^\/N/, ""));
			if (statementCodes.includes(code)) {
				showStatementLesson(code, args);
				$("cmd").value = "";
				$("cmd").focus();
				return;
			}
		}
		if (cur.purchaseDesk && /^(?:\/N)?ME23N(?:\s|$)/.test(cmd)) {
			showPurchaseLesson(tokens(raw.normalize("NFKC")).slice(1));
			$("cmd").value = "";
			$("cmd").focus();
			return;
		}
		if (cur.balanceDesk) {
			const [code, ...args] = tokens(cmd.replace(/^\/N/, ""));
			if (balanceCodes.includes(code)) {
				showBalanceLesson(code, args);
				$("cmd").value = "";
				$("cmd").focus();
				return;
			}
		}
		if (cur.paymentDesk && /^(?:\/N)?(?:F0770|F6782)(?:\s|$)/.test(cmd)) {
			const [code, ...args] = tokens(
				raw.normalize("NFKC").trim().replace(/^\/n/i, ""),
			);
			showPaymentLesson(code.toUpperCase(), args);
			$("cmd").value = "";
			$("cmd").focus();
			return;
		}
		if (active.id === "partner-items") {
			const [code, ...args] = tokens(cmd.replace(/^\/N/, ""));
			if (Object.hasOwn(partnerAccounts, code)) {
				showPartnerLesson(code, args);
				$("cmd").value = "";
				$("cmd").focus();
				return;
			}
		}
		if (active.id === "bank-items" && cmd === "F1520") {
			courseBankWorklist(cur.bankItem || "");
			return;
		}
		if (active.id === "bank-items" && /^BANK\s/.test(cmd)) {
			const date = cmd.slice(5).trim();
			must(calendarDate(date), "基準日を YYYY-MM-DD で入力してください。");
			renderBankEvidence($("screen"), db, "L001", date);
			return;
		}
		if (active.id === "bank" && /^F6388\s/.test(cmd)) {
			const [, asOf, closingDay = asOf, ...extra] = tokens(cmd);
			must(
				!extra.length && calendarDate(asOf) && calendarDate(closingDay),
				"F6388 照会基準日 [期末日] と入力してください。",
			);
			showBankMonitor($("screen"), db, "L001", asOf, closingDay);
			return;
		}
		if (active.id === "bank" && /^(F1564|BANK)\s/.test(cmd)) {
			const [action, date, ...extra] = cmd.split(/\s+/);
			must(
				!extra.length && calendarDate(date),
				"基準日を YYYY-MM-DD で入力してください。",
			);
			if (action === "F1564") showBankStatements($("screen"), db, "L001", date);
			else renderBankEvidence($("screen"), db, "L001", date);
			return;
		}
		if (peer && cmd.startsWith("BANK ")) {
			const [, company, asOf = active.partner.asOf, ...other] = tokens(cmd);
			must(
				["PLANT", "HQ"].includes(company) && !other.length,
				"BANK PLANT または BANK HQ に基準日を続けます。",
			);
			showPoolBank(company, asOf);
			return;
		}
		if (cmd === "EXPORT") {
			download();
			return;
		}
		if (cmd.startsWith("REPORT ") && !cur.prompt.startsWith("REPORT ")) {
			const [, date, name] = tokens(raw);
			result("", report(db, date, name));
			return;
		}
		if (
			/^(SELECT|WITH)\s/i.test(raw) &&
			!cur.prompt.startsWith("SELECT") &&
			!cur.prompt.startsWith("ABAP SQL")
		) {
			result("", sql(db, raw));
			return;
		}
		const r = await cur.check(raw, {
			db,
			peer,
			draft: record.draft,
			backup: record.backup,
			jobInputs: record.jobInputs || [],
		});
		if (r.jobInput) (record.jobInputs ??= []).push(r.jobInput);
		if (r.backup) record.backup = r.backup;
		if (r.restore) {
			record.restored = true;
			record.events = [];
			rehydrate();
		}
		if (r.draft) record.draft = r.draft;
		if (r.positionProfile) record.positionProfile = r.positionProfile;
		if (r.resetExam) {
			record.events = [];
			rehydrate();
		}
		if (r.event) {
			const status = (r.company === "HQ" ? peer : db).replay(r.event);
			if (status !== "posted 0, already posted 1")
				record.events.push({ line: r.event, company: r.company });
		}
		if (r.xml) {
			importFile(r.xml, r.day);
			record.events.push({ xml: r.xml, day: r.day });
		}
		if (r.reviewEvent) {
			const row = report(
				db,
				splitEvent(r.event).date,
				"journal-verification",
			).rows.find((x) => x[1] === r.reviewEvent);
			r.message = [r.reviewEvent, row[4], row[11], row[12]]
				.filter(Boolean)
				.join("　");
			r.showDoc = row[12];
			if (row[11] === "PERIOD-CLOSED")
				r.periodCause = { posting: row[7], asOf: row[2] };
			if (!r.showDoc)
				r.grid = {
					columns: ["提出版", "証憑参照", "予定した仕訳", "転記された仕訳行"],
					rows: [[row[3], row[8], row[10], "0"]],
				};
		}
		if (r.showDoc && !r.grid)
			r.grid = captureDoc(r.showDoc, r.company === "HQ" ? peer : db);
		record.last = { message: r.message || "照合できました。", grid: r.grid };
		if (r.reopenDraft) {
			record.i--;
			save();
			render();
			return;
		}
		if (!r.stay) {
			if (record.i < active.steps.length) record.i++;
			else record.review.shift();
		}
		save();
		meter();
		if (!r.stay) {
			const verb = r.event?.split(" ")[2];
			const kind = r.reviewEvent
				? r.showDoc
					? "posted"
					: "confirmed"
				: verb === "reconcile"
					? "matched"
					: r.event
						? "posted"
						: cmd === "SIMULATE"
							? "simulated"
							: !currentStep()
								? "complete"
								: "confirmed";
			receiptEffect(kind);
			$("step-coach").hidden = true;
			$("voucher-editor").hidden = true;
			$("line").hidden = true;
			$("buttons").replaceChildren();
			$("feedback").textContent = "✓ 引継ぎに記録しました。";
			result(record.last.message, record.last.grid);
			if (r.periodCause) addPeriodInquiry($("screen"), () => db, r.periodCause);
			if (active.id === "triage" && cmd === "SM37")
				showJobMonitor($("screen"), basisLogbook(saved.seed).runs);
			addButton(
				$("buttons"),
				!currentStep() ? "当番の結果を見る　↵" : "次の作業へ　↵",
				() => render(),
			).focus();
		} else {
			result(record.last.message, record.last.grid);
			if (r.event) receiptEffect("posted");
			$("cmd").value = "";
			$("cmd").focus();
		}
		return true;
	} catch (e) {
		flagReview();
		if (
			["SIMULATE", "POST"].includes(cmd) &&
			active.id === "fb01" &&
			record.draft
		) {
			result("", draftReview(record.draft).grid);
		}
		$("feedback").textContent = e.message || String(e);
		$("cmd").select();
	} finally {
		if (!$("line").hidden) {
			$("cmd").select();
			$("cmd").focus();
		}
	}
}
$("notebook").addEventListener("toggle", () => {
	if ($("notebook").open && recallTrack()) withBook(flagReview, true);
});
$("line").onsubmit = (e) => {
	e.preventDefault();
	submit($("cmd").value);
};
function leaveStation() {
	if (guidedShift) showGuidedDirectory();
	else home();
}
$("home").onclick = leaveStation;
$("resume").onclick = resume;
document.addEventListener("keydown", (e) => {
	if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
	if (e.key === "Escape" && active && !$("term-dialog").open) {
		e.preventDefault();
		leaveStation();
	}
});
try {
	const bytes = Uint8Array.from(atob(ledgerWasm), (c) => c.charCodeAt(0));
	ledgerEngine.initSync({ module: bytes });
	Ledger = ledgerEngine.BrowserLedger;
	portableHandbook();
	initWorkbench();
	initGlossary();
	await prepareCompany();
	const focused = document.activeElement;
	const soundControl = focused?.closest(".sound-controls") ? focused : null;
	initCompany();
	home(false);
	const params = new URLSearchParams(location.search);
	const t = trackMap.get(params.get("station"));
	if (t && params.get("mode") === "guide") startGuidedWork(t);
	else if (t) openTrack(t);
	else if (params.get("mode") === "course") home();
	else if (params.get("mode") === "guide") openWorkbench("guide");
	else {
		const code = canon(params.get("tcode") || "").replace(/^\/N/, "");
		// A shared link opens a registered screen. Commands that need an action
		// or a payload must still be entered by the operator in the workbench.
		const screen =
			Object.hasOwn(companyFunctions, code) &&
			!["POST", "EXPORT", "SELECT", "REPORT", "COMPANY"].includes(code);
		openWorkbench("free", screen ? code : undefined);
	}
	soundControl?.focus({ preventScroll: true });
} catch (e) {
	$("overall").textContent = "起動エラー　" + String(e);
	console.error(e);
}
