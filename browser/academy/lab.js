const book = JSON.parse(document.getElementById("catalog").textContent);
const day = "2026-07-31";
let Ledger;
function openLedger(events = [], company = "L001") {
	const db = Ledger.for_company(company, events.join("\n"));
	db.training_tables();
	return db;
}
function sql(db, text) {
	return JSON.parse(db.select(text));
}
function queryGrid(db, route, fields) {
	return JSON.parse(db.query(route, new URLSearchParams(fields).toString()));
}
function gridRows(data) {
	return data.rows.map((row) =>
		Object.fromEntries(data.columns.map((key, i) => [key, row[i]])),
	);
}
function queryRows(db, route, fields) {
	return gridRows(queryGrid(db, route, fields));
}
function report(db, date, name, filters = {}) {
	return queryGrid(db, "/api/report", { ...filters, day: date, name });
}
function reportRows(ledger, day, name, filters) {
	return gridRows(report(ledger, day, name, filters));
}
function fail(message) {
	throw Error(message);
}
function canon(s) {
	return String(s).normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
}
function must(ok, message) {
	if (!ok) fail(message);
}
function eq(a, b) {
	return JSON.stringify(a) === JSON.stringify(b);
}
function splitEvent(line) {
	const [date, id, verb, ...args] = line.split(/\s+/);
	return { date, id, verb, args };
}
function tokens(text) {
	return text.trim().split(/\s+/);
}
function step(title, brief, prompt, notes, check, example) {
	return { title, brief, prompt, notes, check, example };
}
function exact(title, brief, prompt, answer, notes, success) {
	return step(
		title,
		brief,
		prompt,
		notes,
		(raw) => {
			must(
				canon(raw) === canon(answer),
				"証憑・日付・入力形式を確認してください。",
			);
			return { message: success || notes };
		},
		answer,
	);
}
function named(title, brief, code, notes, data) {
	return step(
		title,
		brief,
		"T-code と照会キー",
		notes,
		(raw) => {
			must(
				canon(raw).replace(/^\/N/, "") === code,
				"対象者・対象時刻・照会先を照合してください。",
			);
			return { message: data };
		},
		code,
	);
}
const baseSeed = [
	"2026-07-01 CAP capital 300000",
	"2026-07-29 OLD expense 300",
];
function postFixture(amount) {
	return (
		day +
		" JV-731 journal BK-731 " +
		day +
		" 5100 D " +
		amount +
		" 1000 C " +
		amount
	);
}
function statement(db, query) {
	const result = sql(db, query);
	return { grid: result };
}
const schemaNote =
	"BKPF（ヘッダ）: BUKRS・GJAHR・BELNR・BUDAT・BLDAT・XBLNR。ACDOCA（元帳明細）: RLDNR・RBUKRS・GJAHR・BELNR・DOCLN・RACCT・RHCUR・HSL・RCNTR（原価センタ）・SCNTR（配賦元）。日本円の HSL は借方を正とする。両表は LAB_ID で教材の元伝票にも戻れる。";
function filtering(text, allowed) {
	const pairs = tokens(canon(text)).map((t) => t.split("="));
	must(
		pairs.every(
			([k, v, ...rest]) =>
				allowed.includes(k) && v && /^[A-Z0-9-]+$/.test(v) && !rest.length,
		),
		"条件を 項目=値 の組で入力してください。",
	);
	return Object.fromEntries(pairs);
}
function where(fields) {
	return Object.entries(fields)
		.map(([k, v]) => k + "='" + v + "'")
		.join(" AND ");
}
function sqlTask(title, brief, notes, reference, amount) {
	return step(
		title,
		brief,
		"SELECT 文（SQLite）",
		schemaNote + "\n" + notes,
		(raw, env) => {
			const grid = sql(env.db, raw);
			const compare = (db, g) => eq(g.rows, sql(db, reference).rows);
			must(
				compare(env.db, grid),
				"行・列・順序を照合してください。SQL は実行できましたが指定した結果と異なります。",
			);
			const alt = openLedger([
				...baseSeed,
				"2026-07-30 ALT expense 22",
				postFixture(amount + 321),
				"2026-07-31 OTHER expense 17",
			]);
			try {
				must(
					compare(alt, sql(alt, raw)),
					"入力明細が変わると結果が合いません。定数や行位置を使わず、指定された項目から求めてください。",
				);
			} finally {
				alt.free();
			}
			return { grid, message: "異なる金額の検算用帳簿でも一致しました。" };
		},
	);
}
function draftEvent(draft, id = "JV-731") {
	return [
		draft.postingDate,
		id,
		"journal",
		draft.reference,
		draft.docDate,
		...draft.lines.flatMap(([pk, acct, value]) => [
			acct,
			pk === "40" ? "D" : "C",
			value,
		]),
	].join(" ");
}
const draftAccounts = {
	1000: "預金",
	3000: "資本金",
	4000: "売上高",
	5100: "費用",
};
function draftReview(draft) {
	let debit = 0,
		credit = 0;
	const rows = draft.lines.map(([key, account, amount], i) => {
		const value = Number(amount);
		if (key === "40") debit += value;
		else credit += value;
		return [
			i + 1,
			key,
			account + " " + draftAccounts[account],
			key === "40" ? value : "",
			key === "50" ? value : "",
		];
	});
	const gap = debit - credit;
	const message =
		"借方 " +
		debit +
		" 円　貸方 " +
		credit +
		" 円　差額 " +
		Math.abs(gap) +
		" 円" +
		(gap === 0 ? "" : gap > 0 ? "（借方が多い）" : "（貸方が多い）");
	return {
		message,
		grid: { columns: ["行", "キー", "勘定", "借方 JPY", "貸方 JPY"], rows },
		gap,
	};
}
function editDraft(draft, cmd) {
	const parts = tokens(cmd);
	let at = draft.lines.length;
	if (parts[0] === "EDIT" || parts[0] === "DELETE") {
		const op = parts.shift(),
			line = parts.shift();
		must(
			/^[1-9]\d*$/.test(line) && Number(line) <= draft.lines.length,
			"明細に表示された行番号を指定してください。",
		);
		at = Number(line) - 1;
		if (op === "DELETE") {
			must(!parts.length, "DELETE 行番号 で一行を外せます。");
			draft.lines.splice(at, 1);
			return;
		}
	} else if (cmd === "UNDO") {
		must(draft.lines.length, "取り消せる入力行がありません。");
		draft.lines.pop();
		return;
	} else if (cmd === "DRAFT") return;
	const [key, account, amount, ...extra] = parts;
	must(
		["40", "50"].includes(key) &&
			Object.hasOwn(draftAccounts, account) &&
			!extra.length,
		"転記キー 40/50、G/L 勘定、円額を入力してください。",
	);
	must(
		/^[1-9]\d{0,9}$/.test(amount) && Number(amount) <= 1000000000,
		"演習の一明細は1円から10億円までの整数です。",
	);
	draft.lines[at] = [key, account, Number(amount)];
}
function simulateFee(ledger, draft, amount) {
	const { message, gap } = draftReview(draft);
	must(
		draft.lines.length >= 2,
		"借方と貸方の明細を入力してください。" + message,
	);
	must(
		gap === 0,
		message + "。銀行通知の金額、転記キー、入力行を照合してください。",
	);
	const tmp = new Ledger(ledger.snapshot(), "");
	try {
		tmp.replay(draftEvent(draft));
		tmp.training_tables();
		const grid = sql(
			tmp,
			"SELECT RACCT,SUM(CASE WHEN HSL>0 THEN HSL ELSE 0 END) AS debit_JPY, SUM(CASE WHEN HSL<0 THEN -HSL ELSE 0 END) AS credit_JPY FROM ACDOCA WHERE LAB_ID='JV-731' GROUP BY RACCT ORDER BY RACCT",
		);
		must(
			eq(grid.rows, [
				["1000", 0, amount],
				["5100", amount, 0],
			]),
			"差額は0円です。" +
				grid.rows
					.map(
						([account, d, c]) =>
							account +
							" " +
							draftAccounts[account] +
							" は借方 " +
							d +
							" 円・貸方 " +
							c +
							" 円",
					)
					.join("、") +
				"。手数料通知の費用と預金の動きを確かめてください。",
		);
		return grid;
	} finally {
		tmp.free();
	}
}
function postingSteps(amount) {
	const n = String(amount);
	return [
		named(
			"一枚の伝票",
			"2026-07-31。銀行から手数料 " +
				n +
				" 円の通知 BK-731 が届いた。会計伝票を入力する取引を開こう。",
			"FB01",
			"FB01 = Post Document。仕訳はヘッダ一件と明細二行以上で構成する。",
			"ヘッダ入力を開きました。",
		),
		step(
			"ヘッダを埋める",
			"会社 L001、通貨 JPY、伝票タイプ SA。銀行証憑 BK-731、証憑日・転記日 2026-07-31。",
			"会社 タイプ 証憑日 転記日 通貨 参照",
			"例 L001 SA 2026-06-30 2026-07-01 JPY BK-630。転記日によって期間が決まる。",
			(raw) => {
				const [
					company,
					type,
					docDate,
					postingDate,
					currency,
					reference,
					...extra
				] = tokens(canon(raw));
				must(
					company === "L001" &&
						type === "SA" &&
						docDate === day &&
						postingDate === day &&
						currency === "JPY" &&
						reference === "BK-731" &&
						!extra.length,
					"会社・伝票タイプ・日付・通貨・参照を証憑と突き合わせてください。",
				);
				return {
					draft: { postingDate, docDate, reference, lines: [] },
					message: "ヘッダを登録しました。次に一行ずつ入力します。",
				};
			},
		),
		step(
			"明細の入力と試算",
			"銀行手数料 " +
				n +
				" 円。会社の科目は 5100 費用、1000 預金。借方と貸方を入力して SIMULATE。入力順は自由です。",
			"転記キー 勘定 円額 ／ EDIT 行 キー 勘定 円額 ／ SIMULATE",
			"40 は G/L 借方、50 は G/L 貸方。例 40 5100 300。DRAFT は入力明細の再表示。EDIT 1 40 5100 300 は1行目の訂正。DELETE 1 は1行目を取り除き、UNDO は末尾一行を取り除く。いずれも転記前の操作。",
			(raw, env) => {
				const draft = { ...env.draft, lines: [...env.draft.lines] },
					cmd = canon(raw);
				if (cmd === "SIMULATE") {
					return {
						draft,
						grid: simulateFee(env.db, draft, amount),
						message:
							"試算できました。POST で確定するまで元帳は更新されません。",
					};
				}
				editDraft(draft, cmd);
				const { message, grid } = draftReview(draft);
				return { stay: true, draft, message, grid };
			},
		),
		step(
			"転記を確定する",
			"試算済みの仕訳を確定する。教材参照は JV-731。",
			"POST ／ BACK で入力に戻る",
			"POST は試算した仕訳を確定する。確認したい行がある場合は BACK で入力を再開できる。",
			(raw, env) => {
				if (canon(raw) === "BACK") {
					const { message, grid } = draftReview(env.draft);
					return { stay: true, reopenDraft: true, message, grid };
				}
				must(canon(raw) === "POST", "POST で転記します。");
				// A handbook may have passed an earlier edition's net-only check.
				simulateFee(env.db, env.draft, amount);
				return {
					event: draftEvent(env.draft),
					showDoc: "JV-731",
					message: "仕訳を確定しました。",
				};
			},
		),
		step(
			"伝票を再照会",
			"会社・年度・伝票番号の三項目で今の伝票を探す。教材での番号は0000000003。",
			"FB03 会社 年度 番号",
			"単一の番号だけでは会社をまたいで伝票を識別できない。",
			(raw, env) => {
				must(
					canon(raw) === "FB03 L001 2026 0000000003",
					"会社・年度と10桁の番号を確認してください。",
				);
				return statement(
					env.db,
					"SELECT BUKRS,GJAHR,BELNR,XBLNR FROM BKPF WHERE BUKRS='L001' AND GJAHR='2026' AND BELNR='0000000003'",
				);
			},
		),
	];
}
function tableSteps(amount) {
	return [
		named(
			"データブラウザを開く",
			"監査担当から、手数料伝票の相手勘定をテーブルで確認してほしいと依頼された。",
			"SE16H",
			"SE16H でテーブル・抽出条件・表示項目を指定する。",
			"テーブル選択へ。",
		),
		exact(
			"テーブルを選ぶ",
			"会社コード通貨の金額を含む Universal Journal の明細を開く。",
			"テーブル名",
			"ACDOCA",
			schemaNote,
		),
		step(
			"選択条件",
			"会社 L001、主元帳 0L、年度2026、伝票0000000003だけを抽出する。",
			"項目=値 を空白で区切る",
			schemaNote,
			(raw, env) => {
				const fields = filtering(raw, ["RBUKRS", "RLDNR", "GJAHR", "BELNR"]);
				must(
					fields.RBUKRS === "L001" &&
						fields.RLDNR === "0L" &&
						fields.GJAHR === "2026" &&
						fields.BELNR === "0000000003",
					"会社・元帳・年度・伝票番号の四条件を確認してください。",
				);
				return {
					grid: sql(
						env.db,
						"SELECT RLDNR,RBUKRS,GJAHR,BELNR,DOCLN,RACCT,HSL FROM ACDOCA WHERE " +
							where(fields) +
							" ORDER BY DOCLN",
					),
					message: "抽出した明細の勘定と符号から相手勘定を確認できます。",
				};
			},
		),
		step(
			"グループ集計",
			"同じ抽出範囲で勘定別に会社コード通貨額を合計する。",
			"GROUP 項目 SUM 項目",
			"SE16H のグループ・合計の指定を、この端末では一行で表す。",
			(raw, env) => {
				must(
					canon(raw) === "GROUP RACCT SUM HSL",
					"RACCT をグループ、HSL を合計に指定します。",
				);
				return statement(
					env.db,
					"SELECT RACCT,SUM(HSL) FROM ACDOCA WHERE RLDNR='0L' AND RBUKRS='L001' AND GJAHR='2026' AND BELNR='0000000003' GROUP BY RACCT ORDER BY RACCT",
				);
			},
		),
		sqlTask(
			"SQL で同じ伝票を探す",
			"BKPF から参照 BK-731 の会計伝票番号一列を返す。",
			"例 SELECT BELNR FROM BKPF WHERE XBLNR='外部参照'",
			"SELECT BELNR FROM BKPF WHERE XBLNR='BK-731'",
			amount,
		),
		sqlTask(
			"ヘッダと明細を結ぶ",
			"参照 BK-731 の全明細を勘定、符号付き金額の二列で返す。勘定昇順、同一勘定内は明細番号昇順。",
			"JOIN のキーは会社・年度・伝票番号。例 FROM BKPF b JOIN ACDOCA a ON b.BUKRS=a.RBUKRS AND b.GJAHR=a.GJAHR AND b.BELNR=a.BELNR",
			"SELECT a.RACCT,a.HSL FROM BKPF b JOIN ACDOCA a ON b.BUKRS=a.RBUKRS AND b.GJAHR=a.GJAHR AND b.BELNR=a.BELNR WHERE b.XBLNR='BK-731' ORDER BY a.RACCT,a.DOCLN",
			amount,
		),
		sqlTask(
			"試算表を書く",
			"0L元帳の全明細について勘定・金額合計の二列を作る。勘定昇順。追加の手数料が来ても使える照会にする。",
			"SELECT 項目,SUM(金額項目) FROM 表 WHERE 条件 GROUP BY 項目 ORDER BY 項目",
			"SELECT RACCT,SUM(HSL) FROM ACDOCA WHERE RLDNR='0L' GROUP BY RACCT ORDER BY RACCT",
			amount,
		),
	];
}
const basisNotes =
	"SM37 は実行ジョブとジョブログ、ST22 は ABAP ダンプ、SM13 は更新要求、SM21 はシステムログ、SM12 はロックを照会する。時刻・インスタンス・実行ユーザー・業務参照を関連付ける。SU53 はアクセス拒否直後の同じユーザーの失敗した権限チェックを調べる。";
function basisSteps(seed) {
	const id = "PAY" + (110 + (seed % 800)),
		server = "APP" + (1 + (seed % 2)),
		failed = "UP" + (200 + (seed % 600)),
		owner = "FI_BATCH",
		ref = "RIM-10";
	const rows = [
		[
			"SM37 " + id,
			"支払ジョブの結果",
			"ジョブ " + id + "（2026-04-10 22:13）のログを調べる。",
			"22:13:07 Canceled　" +
				server +
				" ／ " +
				owner +
				"。支払案 PLAN。銀行連携後に後続処理が停止。",
		],
		[
			"ST22 " + server,
			"該当インスタンスのダンプ",
			"同時刻、ジョブのインスタンスを調べる。",
			"22:13:07　" +
				owner +
				"　ZFI_OUTPUT　記帳後の明細出力中断。更新要求 " +
				failed +
				" を照合せよ。",
		],
		[
			"SM13 " + failed,
			"更新結果を確かめる",
			"短いダンプだけでは、どの更新が失敗したか分からない。更新要求を照会する。",
			"22:13:06 " +
				failed +
				"　帳票索引の更新中断。業務参照 " +
				ref +
				"。送金の再実行可否は銀行側も確認する。",
		],
		[
			"SM21 " + server,
			"停止した範囲を読む",
			"システムログを同一インスタンスに絞る。",
			"22:13:05 出力先接続停止。22:16:10 復旧。支払受付の記録は銀行側にある。",
		],
		[
			"SM12 " + owner,
			"ロック所有者を確認",
			"復旧直後に別の当直者が「全部ロックを消す？」と聞いてきた。対象所有者だけを表示する。",
			"所有者 " +
				owner +
				" の有効なロックは0件。別セッションの作業へ介入する必要はない。",
		],
		[
			"BANK " + ref,
			"銀行側の受付を照合",
			"対外送金の受理を銀行通知で照会する。BANK は教材の受信箱。",
			"参照 " + ref + "　RIM　引落 118,200 JPY　受付1件。",
		],
	];
	return [
		...rows.map(([code, t, q, r]) => named(t, q, code, basisNotes, r)),
		exact(
			"復元点の判断",
			"銀行に引落一件。復元済み DB は支払案 PLAN まで。外部送金を再発行するか、帳簿だけを再構成するか。",
			"RESEND または REBOOK",
			"REBOOK",
			"ジョブの失敗後も外部決済は成立する。復元したDB・銀行通知・承認記録を突き合わせる。",
		),
		step(
			"会計側だけを回復",
			"教材のオフライン元帳で2026-04-10付の伝票 RUN を再構成する。外部送信は行われない。",
			"POST 日付 ID pay-run 案",
			"確定済み支払案は PLAN。",
			(raw) => {
				const line = "2026-04-10 RUN pay-run PLAN";
				must(
					canon(raw) === canon("POST " + line),
					"日付・ID・元の案を確認してください。",
				);
				return { event: line, message: "会計伝票を復元しました。" };
			},
		),
		step(
			"同一要求の再送",
			"一つ前と同じ伝票を再送し、重複が生じるかを調べる。",
			"POST 日付 ID pay-run 案",
			"同一IDと内容を再利用する。",
			(raw, env) => {
				const line = "2026-04-10 RUN pay-run PLAN";
				must(
					canon(raw) === canon("POST " + line),
					"元のIDと内容で再送してください。",
				);
				const result = env.db.replay(line);
				must(
					result === "posted 0, already posted 1",
					"重複記帳が発生しました。",
				);
				return { message: result };
			},
		),
		step(
			"銀行明細を復元",
			"銀行から取得した参照 RIM-10 を2026-04-11付の明細 ST に記録。引落118,200円。",
			"POST 日付 ID bank-line 銀行参照 IN/OUT 円額",
			"口座の実際の引落から銀行側明細を再構成する。",
			(raw) => {
				const event = "2026-04-11 ST bank-line RIM-10 OUT 118200";
				must(
					canon(raw) === canon("POST " + event),
					"銀行参照・入出金方向・金額を確認してください。",
				);
				return { event, message: "銀行通知を記録しました。" };
			},
		),
		step(
			"銀行一行に仕訳二件を照合",
			"通知 ST の実出金は RUN.1 と RUN.2 の合計。RUN.3 は全額相殺で送金を伴わない。",
			"POST 日付 ID reconcile 明細 仕訳…",
			"日付 2026-04-11、受付ID MATCH。",
			(raw, env) => {
				const v = tokens(raw);
				must(
					canon(v.slice(0, 5).join(" ")) ===
						"POST 2026-04-11 MATCH RECONCILE ST" &&
						eq(v.slice(5).sort(), ["RUN.1", "RUN.2"]),
					"銀行明細に実出金の二件を対応させます。",
				);
				return {
					event: v.slice(1).join(" "),
					message: "銀行照合成立。帳簿の支払と外部受付が対応しました。",
				};
			},
		),
		step(
			"基準日の再照会",
			"今朝の復旧作業後に2026-04-10の支払履歴をもう一度読む。",
			"REPORT 2026-04-10 payment-history",
			"当時の支払案・実行・純支払額を確認する。",
			(raw, env) => {
				must(
					canon(raw) === "REPORT 2026-04-10 PAYMENT-HISTORY",
					"基準日と支払履歴を指定します。",
				);
				return { grid: report(env.db, "2026-04-10", "payment-history") };
			},
		),

		exact(
			"業務再開の引継ぎ",
			"FI は追加の送金件数、BASIS は失敗した更新ID、両者は銀行受付額を引き継ぐ。三つを順に入力。",
			"追加送金件数 更新ID 銀行受付額",
			"0 " + failed + " 118200",
			"会計復元と銀行の再送を区別し、元ジョブの失敗記録も保管する。",
		),
		step(
			"権限エラーを切り分ける",
			"担当 MIKA は帳票を表示できるが L001 の転記を拒否された。本人の失敗直後の診断を開く。",
			"取引コード 利用者",
			basisNotes,
			(raw) => {
				must(
					canon(raw).replace(/^\/N/, "") === "SU53 MIKA",
					"失敗した本人の利用者名で SU53 を照会してください。",
				);
				const attempt = startQas().failures.MIKA;
				const checks = checkQas(
					attempt.user,
					attempt.transaction,
					attempt.company,
				);
				return {
					message: qasAttemptName(attempt),
					grid: qasCheckGrid(checks, true),
				};
			},
		),
		exact(
			"権限の依頼票",
			"権限管理者に対象会社と不足活動を伝える。表示・全会社の更新へ拡張する必要はない。",
			"会社 活動番号",
			"L001 01",
			"利用者・操作・会社・失敗した時刻の記録を、承認された業務ロールの範囲と突き合わせる。",
		),
	];
}
function bankItemSteps() {
	const correction = (title, brief, item, action, args, id, hint) => ({
		...step(title, brief, "F1520 または照合操作", hint, (raw) => {
			const [verb, ...values] = tokens(raw);
			must(
				verb.toLowerCase() === action &&
					values[0] === args[0] &&
					eq(values.slice(1).sort(), args.slice(1).sort()),
				hint,
			);
			return {
				event: ["2026-11-01", id, action, ...values].join(" "),
				message: "照合履歴に " + id + " を記録しました。",
			};
		}),
		bankItem: item,
	});
	return [
		correction(
			"参照が異なる照合を取り消す",
			"銀行の取引通知には銀行参照 DEBIT-32、顧客の振替参照 SW-32 とある。明細 NOTICE と現在の照合相手の伝票を読み、誤った対応を取り消せ。",
			"NOTICE",
			"unmatch",
			["OLD"],
			"RESET",
			"SW-31 の貸付と SW-32 の貸付は各40,000円。取消対象は照合伝票 OLD。",
		),
		correction(
			"正しい貸付伝票を選ぶ",
			"銀行参照 DEBIT-32 の取引通知が指定する振替は SW-32。対応する貸付だけを選び、11月1日付で照合せよ。",
			"NOTICE",
			"reconcile",
			["NOTICE", "L35"],
			"FIX",
			"差額が0円でも、通知の顧客参照 SW-32 と元伝票の参照を突き合わせる。",
		),
		correction(
			"手数料控除後の入金を照合する",
			"CORAL の送金通知 REM-61：請求 INV の入金30,000円から手数料300円を差し引く。銀行明細 NET を対応する二件の預金仕訳と照合せよ。",
			"NET",
			"reconcile",
			["NET", "RECEIPT", "FEE"],
			"NETMATCH",
			"符号を保って合計する。入金の預金借方は正、手数料の預金貸方は負。",
		),
		exact(
			"月末の証跡を引き継ぐ",
			"BANK で10月31日と11月1日を照会せよ。NOTICE の照合伝票番号を日付順に、その後に10月末の帳簿預金残高を記せ。",
			"10月末の照合 11月1日の照合 円額",
			"OLD FIX 49700",
			"資本金100,000円、貸付80,000円、差引入金29,700円。照合伝票は既存の仕訳に対応を付す。",
		),
		{
			...step(
				"手数料の元伝票を監査担当へ渡す",
				"差引入金 NET のうち、300円を費用に計上した根拠を求められた。対応する元伝票を開き、会社コード、会計年度、10桁の伝票番号、借方と貸方の勘定番号を順に答えよ。",
				"会社 年度 伝票番号 借方勘定 貸方勘定",
				"NETMATCH に対応する二件の元伝票を照会する。取引高の借方に費用がある方を選ぶ。",
				(raw, env) => {
					const entry = journalEntry(env.db, "FEE", "2026-11-01");
					const { company, year, number } = entry.header;
					const debit = entry.items.rows.find((r) => r[3] === "300")[1],
						credit = entry.items.rows.find((r) => r[4] === "300")[1];
					must(
						canon(raw) === [company, year, number, debit, credit].join(" "),
						"照合伝票番号と元伝票番号を区別し、手数料の借方・貸方を確認してください。",
					);
					return {
						message:
							"手数料の元伝票 " +
							number +
							" を特定しました。借方は費用、貸方は預金です。",
					};
				},
			),
			bankItem: "NET",
		},
	];
}
function bankSteps() {
	return ["bank-opening", "bank-day"]
		.flatMap((name, i) =>
			["PREVIEW", "IMPORT"].map((mode) =>
				step(
					mode === "PREVIEW" ? "銀行明細を仮取込" : "前後残高を確認して取込",
					name +
						".xml。" +
						(i
							? "6月4日受領。開始100,000円、入金30,000円・手数料300円。"
							: "6月3日受領。最初の明細。口座と通貨を確認する。"),
					mode + " ファイル名",
					"実際に camt.053 を解析し、残高・口座・重複を検査する。",
					(raw, env) => {
						must(
							canon(raw) === mode + " " + name.toUpperCase() + ".XML",
							"対象ファイルと操作を確認してください。",
						);
						const body = {
							day: i ? "2026-06-04" : "2026-06-03",
							xml: book.xml[name],
							commit: mode === "IMPORT",
						};
						if (mode === "IMPORT")
							return {
								xml: name,
								day: body.day,
								message: "帳簿に明細を取り込みました。",
							};
						const preview = JSON.parse(
							env.db.change("/api/bank-file", JSON.stringify(body)),
						);
						const [statement] = groupBankStatements(preview.entries);
						return {
							message:
								"検査完了　明細表 " +
								statement.sequence +
								"　取込日 " +
								body.day +
								"　期首 " +
								displayYen(statement.opening_JPY) +
								"　期末 " +
								displayYen(statement.closing_JPY),
							grid: {
								columns: ["銀行参照", "記帳日", "起算日", "入出金 JPY"],
								rows: statement.items.map((row) => [
									row.bank_ref,
									row.booking_day,
									row.value_day || "—",
									row.signed_JPY,
								]),
							},
						};
					},
				),
			),
		)
		.concat(
			exact(
				"銀行通知の残高",
				"終了残高を円で回答する。",
				"円額",
				"129700",
				"銀行の記帳基準日と帳簿の取込処理日は別々に照会できる。",
			),
			step(
				"取込日で照会範囲を区切る",
				"6月3日と4日の業務終了時に経理が受け付けていた最後の明細表通番を、二つ順に回答する。",
				"6月3日の通番 6月4日の通番",
				"F1564 2026-06-03 と F1564 2026-06-04 を開く。明細表の期末日と取込日は異なる。",
				(raw, env) => {
					const sequences = ["2026-06-03", "2026-06-04"].map(
						(day) =>
							groupBankStatements(report(env.db, day, "bank-files")).at(-1)
								?.sequence,
					);
					must(
						canon(raw) === sequences.join(" "),
						"基準日までの取込記録のうち、最後の明細表通番を読み取ってください。",
					);
					return {
						message: "取込記録で確認した通番　" + sequences.join(" → "),
					};
				},
			),
			step(
				"残高と未照合件数を検算する",
				"6月4日の取込後、6月1日を期末とする明細の残高差額と、その明細表の未照合件数を尋ねられた。円額と件数を順に答えよ。",
				"差額 未照合件数",
				"F6388 2026-06-04 2026-06-01 で日末の残高と対応付けの件数を調べる。",
				(raw, env) => {
					const row = reportRows(env.db, "2026-06-04", "bank-monitor").find(
						(r) => r.closing_day === "2026-06-01",
					);
					must(row?.last_statement, "明細表62番を取り込んでください。");
					const answer = [
						BigInt(row.closing_JPY) - BigInt(row.ledger_JPY),
						BigInt(row.item_count) - BigInt(row.matched_count),
					].join(" ");
					must(
						canon(raw) === answer,
						"銀行残高と同日の帳簿残高との差、および未照合明細の件数を読んでください。",
					);
					return {
						message: "残高は一致し、出資金の明細1件には照合伝票がありません。",
					};
				},
			),
			step(
				"期末後の仕訳を特定する",
				"6月1日の預金残高から4日の帳簿残高までを説明せよ。期末後の入金伝票ID、出金伝票ID、預金の純増減を順に答えよ。",
				"入金伝票 出金伝票 純増減",
				"F6388 2026-06-04 2026-06-01 の「期末後の預金仕訳」を開く。元伝票で勘定1000の借方・貸方を読む。",
				(raw, env) => {
					const later = report(
						env.db,
						"2026-06-04",
						"bank-evidence",
					).rows.filter(
						([date, side]) => side === "book" && date > "2026-06-01",
					);
					const answer = [
						later.find((r) => BigInt(r[4]) > 0n)?.[2],
						later.find((r) => BigInt(r[4]) < 0n)?.[2],
						later.reduce((sum, r) => sum + BigInt(r[4]), 0n),
					].join(" ");
					must(
						canon(raw) === answer,
						"元帳で預金が増えた伝票と減った伝票を見分け、符号付きの合計を求めてください。",
					);
					return {
						message:
							"100,000円に入金30,000円を加え、手数料300円を引くと129,700円。6月1日の期末残高は100,000円です。",
					};
				},
			),
		);
}
const alias = {
	FB60: "ap-invoice",
	FB70: "ar-invoice",
	ME21N: "po",
	MIGO: "receive",
	MIRO: "bill",
	FBRA: "reset",
	FB08: "reverse",
	"F-28": "cash",
	"F-53": "pay",
	"F-32": "clear",
};
function action(text) {
	const [first, ...rest] = tokens(text);
	const v = first.toUpperCase().replace(/^\/N/, "");
	return [alias[v] || first.toLowerCase(), ...rest];
}
function evidenceFields(ev) {
	const signature = operations[ev.verb][1];
	const names = signature.replace(/[\[\]…]/g, "").split(" ");
	const repeat = {
		journal: ["勘定", "借貸", "金額"],
		adjust: ["勘定", "借貸", "金額"],
		distribute: ["受け手", "重み"],
		terms: ["日数", "割引率bp"],
	}[ev.verb];
	if (ev.verb === "credit-note" && ev.args.length === 3) names.splice(2, 1);
	return ev.args.map((value, i) => ({
		label:
			names[i] ||
			(repeat ? repeat[(i - names.length) % repeat.length] : names.at(-1)),
		value,
	}));
}
function verbSlip(ev) {
	return [
		operations[ev.verb][0] + "。",
		...evidenceFields(ev).map((f) => f.label + "　" + f.value),
	].join("\n");
}
function scenarioSteps(key, c) {
	if (key === "journal-review") return journalReviewSteps(c);
	const steps = c.events.map((line) => {
		const e = splitEvent(line);
		const [label, signature] = operations[e.verb];
		const aliasName = Object.keys(alias).find((k) => alias[k] === e.verb);
		const task = step(
			label,
			"証憑 " + e.id + "　／　転記日 " + e.date + "\n" + verbSlip(e),
			"業務コマンドと証憑の値",
			e.verb +
				" " +
				signature +
				(aliasName ? "　／　" + aliasName + " でも入力可" : "") +
				"\n日付と受付番号はこの作業票から端末が補う。HELP で全操作を表示。",
			(raw) => {
				const [verb, ...args] = action(raw);
				must(
					verb === e.verb && canon(args.join(" ")) === canon(e.args.join(" ")),
					"証憑と処理が一致しません。操作手帳で項目の順を確認してください。",
				);
				return {
					event: line,
					message: e.id + " を受け付けました。",
					showDoc: e.id,
				};
			},
		);
		task.guideEvent = e;
		task.example = [aliasName || e.verb, ...e.args].join(" ");
		return task;
	});
	const d = c.dispatch;
	steps.push(
		step(
			"担当部署からの照会",
			d.date + " 現在。" + d.question + "　先に " + d.report + " 帳票を出す。",
			"REPORT 日付 帳票",
			"残高と明細は指定の基準日で切る。後日受けた証憑を過去に含めない。",
			(raw, env) => {
				must(
					canon(raw) === canon("REPORT " + d.date + " " + d.report),
					"基準日と帳票名を照合してください。",
				);
				return { grid: report(env.db, d.date, d.report) };
			},
			"REPORT " + d.date + " " + d.report,
		),
	);
	steps.push(
		exact(
			"根拠を添えて引き継ぐ",
			d.question,
			"数値・伝票番号・指定項目",
			d.answer,
			d.reason + "　REPORT " + d.date + " " + d.report + " で再照会できます。",
		),
	);
	return steps;
}
function codeTest(raw, examples) {
	must(raw.length <= 4096, "式は4096文字以内で入力してください。");
	const script = Uint8Array.from(atob(expressionWorker), (c) =>
		c.charCodeAt(0),
	);
	const url = URL.createObjectURL(
		new Blob([script], { type: "text/javascript" }),
	);
	return new Promise((resolve, reject) => {
		const worker = new Worker(url);
		const finish = (fn, value) => {
			clearTimeout(timer);
			worker.terminate();
			URL.revokeObjectURL(url);
			fn(value);
		};
		const timer = setTimeout(
			() =>
				finish(reject, Error("実行時間を超えました。式を簡単にしてください。")),
			5000,
		);
		worker.onerror = (e) => finish(reject, Error(e.message));
		worker.onmessage = (e) =>
			e.data.error
				? finish(reject, Error(e.data.error))
				: finish(resolve, e.data.values);
		worker.postMessage({ source: raw, examples });
	});
}
function codingSteps() {
	return [
		step(
			"業務明細を合計する関数",
			"rows は符号付き金額の配列。例 [120,-20,5] → 105。空の帳簿と負額も処理する JavaScript 式を書こう。",
			"JavaScript 式",
			"reduce は各明細を累計に加える。例 rows.reduce((total, value) => total + value, 0)",
			async (raw) => {
				const samples = [
					[120, -20, 5],
					[],
					[-11, -7],
					[10000, -10000],
					[3, 3, 9],
				];
				must(
					eq(await codeTest(raw, samples), [105, 0, -18, 0, 15]),
					"空・負額・相殺を含む検算例で結果が異なります。",
				);
				return { message: "5組の金額を独立した期待値で検算しました。" };
			},
		),
		step(
			"取消を含めて勘定を抽出する",
			"rows は {acct,amt} の配列。預金勘定1000だけの符号付き合計を返す。",
			"JavaScript 式",
			'例 rows.filter(r => r.acct === "1000").reduce((n,r) => n + r.amt, 0)',
			async (raw) => {
				const f = (acct, amt) => ({ acct, amt }),
					samples = [
						[f("1000", 60), f("5100", -60)],
						[],
						[f("1000", 34), f("1000", -19), f("2000", -15)],
						[f("5100", 12)],
					];
				must(
					eq(await codeTest(raw, samples), [60, 0, 15, 0]),
					"勘定選択、取消または空集合の検算に失敗しました。",
				);
				return { message: "異なる勘定・符号・空配列を検算しました。" };
			},
		),
	];
}
function examEvidence(c) {
	return c.evidence
		.map((r) =>
			[r.date, r.reference, r.issuer, r.note].filter(Boolean).join("　"),
		)
		.join("\n");
}
function examGrade(db, c) {
	const reference = openLedger([...c.starter, ...c.events]);
	// Compare at every event date, including the pre-cutover baseline. Ledger rows
	// may use the operator's own document IDs; compare relationships by their roles.
	const marks = [];
	try {
		const dates = [
			...new Set([...c.starter, ...c.events].map((l) => l.slice(0, 10))),
		].sort();
		for (const name of ["balance", "income", "trial", "fiscal"]) {
			marks.push([
				name,
				dates.every((date) =>
					eq(report(db, date, name), report(reference, date, name)),
				),
			]);
		}
		// IDs on inherited documents identify real evidence. In particular FEE-81
		// and FEE-82 have the same date, amount and kind but only one is a duplicate.
		const inherited = c.starter
			.map((line) => "'" + splitEvent(line).id.replaceAll("'", "''") + "'")
			.join(",");
		const roleCols =
			"SELECT d.day,d.kind,s.day,s.kind,CASE WHEN s.id IN (" +
			inherited +
			") THEN s.id ELSE coalesce(v.reference,'') END FROM links l JOIN documents d ON d.id=l.doc JOIN documents s ON s.id=l.source LEFT JOIN vouchers v ON v.doc=s.id ORDER BY 1,2,3,4,5";
		const clearing =
			"SELECT c.day,c.kind,i.party,i.amount,coalesce(v.reference,b.id) FROM cleared_items x JOIN documents c ON c.id=x.clearing JOIN items i ON i.doc=x.item JOIN documents b ON b.id=i.doc LEFT JOIN vouchers v ON v.doc=b.id WHERE b.kind IN ('ar-invoice','ap-invoice','invoice','bill','cash') ORDER BY 1,2,3,4,5";
		// Compare open items by originating evidence and signed amount, independent
		// of operator-assigned IDs on cash and other lab-created documents.
		const queries = [
			[
				"取引履歴",
				"SELECT day,kind,count(*) FROM documents GROUP BY day,kind ORDER BY day,kind",
			],
			["元伝票との関係", roleCols],
			[
				"証憑・相手・日付",
				"SELECT series,party,reference,doc_date FROM vouchers ORDER BY 1,2,3,4",
			],
			[
				"税コード・課税標準・税額",
				"SELECT code,basis,net,tax FROM tax_items ORDER BY 1,2,3,4",
			],
			[
				"消込先",
				clearing.replace(
					"coalesce(v.reference,b.id)",
					"coalesce(v.reference,b.arguments)",
				),
			],
			[
				"現物数量",
				"SELECT d.day,m.sku,m.quantity FROM movements m JOIN documents d ON d.id=m.doc ORDER BY 1,2,3",
			],
			["期間締め", "SELECT last_day FROM periods ORDER BY 1"],
		];
		for (const [label, q] of queries)
			marks.push([label, eq(sql(db, q).rows, sql(reference, q).rows)]);
		// A reference on a customer remittance carries business meaning even when
		// amount, party and posting date coincide.
		for (const date of dates) {
			const normalized = (ledger) => {
				const g = report(ledger, date, "open");
				const ix = g.columns.indexOf("doc");
				return g.rows.map((r) => r.filter((_, i) => i !== ix).join("|")).sort();
			};
			if (!eq(normalized(db), normalized(reference))) {
				marks.push(["未消込明細 " + date, false]);
				break;
			}
		}
		return marks;
	} finally {
		reference.free();
	}
}
function abapSteps(amount) {
	const notes =
		"この演習で実行できる ABAP SQL の範囲は SELECT FROM 表 FIELDS 列 WHERE 条件 ORDER BY 列 INTO TABLE @DATA(内部表). の一文。ホスト変数は @ で指定。教材では SQLite へ変換して結果を照合する。";
	return [
		step(
			"社内 ABAP レポートの抽出",
			"lv_belnr は調査対象の伝票番号。ACDOCA から対象伝票の RACCT と HSL を勘定昇順（同一勘定内は明細番号昇順）に取得し、内部表 lt_rows に受ける。",
			"ABAP SQL 一文",
			notes +
				"\n例 SELECT FROM bkpf FIELDS belnr WHERE bukrs = @lv_bukrs ORDER BY belnr INTO TABLE @DATA(lt_hdr).",
			(raw, env) => {
				const m = raw
					.trim()
					.match(
						/^SELECT\s+FROM\s+(ACDOCA|BKPF)\s+FIELDS\s+([\w, ]+?)\s+WHERE\s+(.+?)\s+ORDER\s+BY\s+([\w, ]+?)\s+INTO\s+TABLE\s+@DATA\(\s*(\w+)\s*\)\s*\.$/i,
					);
				must(
					m,
					"SELECT FROM・FIELDS・WHERE・ORDER BY・INTO TABLE と文末のピリオドを確認してください。",
				);
				must(
					m[5].toLowerCase() === "lt_rows",
					"指定された結果用内部表は lt_rows です。",
				);
				const make = (id) =>
					"SELECT " +
					m[2] +
					" FROM " +
					m[1] +
					" WHERE " +
					m[3].replace(/@(\w+)/g, (_, key) => {
						const bound = { lv_belnr: id, lv_bukrs: "L001", lv_year: "2026" }[
							key.toLowerCase()
						];
						must(bound, "未宣言のホスト変数です。");
						return "'" + bound + "'";
					}) +
					" ORDER BY " +
					m[4];
				for (const id of ["0000000003", "0000000001"]) {
					const actual = sql(env.db, make(id)),
						wanted = sql(
							env.db,
							"SELECT RACCT,HSL FROM ACDOCA WHERE BELNR='" +
								id +
								"' ORDER BY RACCT,DOCLN",
						);
					must(
						eq(actual.rows, wanted.rows),
						"指定した列・行または並び順が異なります。伝票番号はホスト変数から受け取ります。",
					);
				}
				return {
					grid: sql(env.db, make("0000000003")),
					message: "異なる伝票番号でも lt_rows の明細が一致しました。",
				};
			},
		),
	];
}
function basisLogbook(seed) {
	const which = seed % 2,
		job = "FI_CLOSE",
		batch = "BATCH_FI",
		app = which ? "APP02" : "APP01",
		pid = which ? "U447" : "U331",
		time = which ? "23:19" : "23:07",
		doc = which ? "DOC-91" : "DOC-75";
	const runs = basisJobRuns({ which, job, batch, app, pid, time, doc });
	const logs = {
		SM37: {
			cols: [
				"ジョブ",
				"実行番号",
				"日付",
				"開始時刻",
				"結果",
				"利用者",
				"インスタンス",
			],
			rows: runs.map(jobOverviewRow),
		},
		ST22: {
			cols: ["時刻", "利用者", "インスタンス", "結果"],
			rows: [
				...(which ? [] : [[time, batch, app, "ZFI_RENDER 出力例外"]]),
				["23:04", "DIALOG_A", "APP02", "別利用者の帳票ダンプ"],
			],
		},
		SM13: {
			cols: ["番号", "時刻", "利用者", "参照", "更新結果"],
			rows: [
				[
					pid,
					time,
					batch,
					doc,
					which ? "更新中断・未確定" : "更新成功・確定（QAS は成功記録を保持）",
				],
				["U004", "20:04", "OTHER", "OLD-1", "更新中断・未確定"],
			],
		},
		SM21: {
			cols: ["時刻", "インスタンス", "メッセージ"],
			rows: [
				[time, app, which ? "更新プロセスの異常終了" : "印刷キュー接続中断"],
				["20:04", "APP03", "端末接続終了"],
			],
		},
		SM12: {
			cols: ["所有者", "参照", "ロック"],
			rows: [["DIALOG_A", "OTHER-45", "既存セッションが編集中"]],
		},
	};
	return { runs, logs, which, job, batch, app, pid, time, doc };
}
function basisTriage(seed) {
	const { runs, logs, which, job, pid, doc } = basisLogbook(seed);
	const canceled = runs.find(
		(run) => run.name === job && run.status === "Canceled",
	);
	const abort = canceled.log.find((entry) => entry[1] === "A");
	const failedStep = canceled.steps.find((step) => step.number === abort[2]);
	const views = Object.entries(logs).map(([code, l]) =>
		step(
			"証跡を収集　" +
				{
					SM37: "ジョブ",
					ST22: "ダンプ",
					SM13: "更新要求",
					SM21: "システムログ",
					SM12: "ロック所有者",
				}[code],
			"会社 L001 の " +
				job +
				" が停止。候補行の時刻・利用者・参照を記録し、無関係な事象を区別する。",
			"照会 T-code",
			{
				SM37: "ジョブは自動で実行する仕事です。SM37 で同じ名前の実行を見分け、停止した回の時刻とログを調べます。",
				ST22: "ダンプは、プログラムが異常終了したときの記録です。ST22 の行で発生時刻と利用者をジョブの実行と照らし合わせます。",
				SM13: "更新要求は、帳簿などに変更を保存する依頼です。SM13 で依頼の状態を読み、対象の伝票が保存されたかを調べます。",
				SM21: "システムログは SAP システムが記録した出来事の一覧です。SM21 で同じ時刻の事象を探します。時刻だけで原因を決めず、参照先も照合しましょう。",
				SM12: "ロックは同じ記録を同時に書き換えないための仕組みです。SM12 で対象と所有者を読み、今回の仕事に関係するロックかを確かめます。",
			}[code],
			(raw) => {
				must(canon(raw) === code, "この証跡の照会先を選んでください。");
				return { grid: { columns: l.cols, rows: l.rows } };
			},
			code,
		),
	);
	return [
		...views,
		exact(
			"復旧方針を決める",
			"更新未確定なら修正後の再処理候補 UPDATE、更新確定で帳票だけ失敗なら OUTPUT。直前の照会を LOG コード で再表示できる。",
			"方針 更新番号 業務参照",
			(which ? "UPDATE" : "OUTPUT") + " " + pid + " " + doc,
			"ジョブログの赤色だけで方針は決まらない。SM13の更新結果とST22・SM21の時刻を照合する。",
		),
		exact(
			"復元可能時点を報告",
			"23:20 停止。復元テストで確認した最終コミットは23:17、業務再開は23:32。失われ得る時間と停止から再開までの実績を分単位で。",
			"復元点との差 停止時間",
			"3 12",
			"RPO/RTO は許容目標。ここで測るのは復元点との実績差と業務再開までの実績時間。承認済み目標値と比較する。",
		),
		{
			...exact(
				"停止ステップを引き継ぐ",
				"FI_CLOSE のうち今回 Canceled になった実行を開く。ジョブログの中断行と実行ステップを照合し、翌朝の当番に四項目を引き継ぐ。",
				"実行番号 ステップ番号 プログラム 業務参照",
				[
					canceled.count,
					failedStep.number,
					failedStep.program,
					canceled.reference,
				].join(" "),
				"中断を表す種別 A の行にステップ番号と業務参照がある。同じ実行のステップ一覧から ABAP プログラム名を引く。",
			),
			jobMonitor: true,
		},
	];
}

function transferSteps() {
	const date = "2026-08-03";
	function post(title, brief, cmd, line, notes) {
		return step(title, brief, "T-code と引数", notes, (raw) => {
			must(
				canon(raw).replace(/^\/N/, "") === canon(cmd),
				"T-code と伝票参照・金額を確認してください。",
			);
			return {
				event: date + " " + line,
				showDoc: tokens(line)[0],
				message: "記帳を確定しました。",
			};
		});
	}
	function inspect(title, brief, cmd, notes, query) {
		return step(title, brief, "T-code・キー", notes, (raw, env) => {
			must(
				canon(raw).replace(/^\/N/, "") === canon(cmd),
				"照会対象が違います。",
			);
			return statement(env.db, query);
		});
	}
	return [
		post(
			"車輪を発注",
			"RIM に車輪 WHEEL を3個発注。自社の受付番号は P3。",
			"ME21N RIM WHEEL 3",
			"P3 po RIM WHEEL 3",
			"ME21N = Create Purchase Order。相手先、品目、数量の順。発注だけで総勘定元帳は動かない。",
		),
		inspect(
			"発注明細を再照会",
			"倉庫から明細の確認依頼。発注 P3 を表示する。",
			"ME23N P3",
			"ME23N = Display Purchase Order。",
			"SELECT doc,vendor,sku,quantity FROM purchases WHERE doc='P3'",
		),
		post(
			"部分入庫",
			"3個のうち2個を受領。入庫番号 R2。",
			"MIGO P3 2",
			"R2 receive P3 2",
			"MIGO = Goods Movement。この課題では発注参照の入庫を選択する。",
		),
		post(
			"請求書受領",
			"R2 の2個に対する請求は合計6,300円。登録番号 I2。",
			"MIRO R2 6300",
			"I2 bill R2 6300",
			"MIRO = Enter Incoming Invoice。教材は受領済み明細を参照する。単価差を元帳に反映する。",
		),
		inspect(
			"仕入先明細",
			"仕入先 RIM の未決済請求を調べる。",
			"FBL1N RIM",
			"FBL1N は仕入先明細。ここでは基準日現在の未消込明細を照会する。",
			"SELECT i.doc,i.party,i.amount FROM items i WHERE i.account='2000' AND i.party='RIM' AND NOT EXISTS(SELECT 1 FROM cleared_items c WHERE c.item=i.doc)",
		),
		post(
			"出金を記帳",
			"銀行通知が到着。請求 I2 を全額支払った。",
			"F-53 I2",
			"OUT pay I2",
			"F-53 = Post Outgoing Payments。仕入先と照合した請求を指定する。",
		),
		inspect(
			"預金勘定明細",
			"勘定1000で支払の符号を確認する。",
			"FBL3N 1000",
			"FBL3N は G/L 明細。借方を正、貸方を負で読む。",
			"SELECT LAB_ID,RACCT,HSL FROM ACDOCA WHERE RACCT='1000' ORDER BY BELNR",
		),
		post(
			"得意先から入金",
			"得意先 AO の2000円の着金。銀行通知は請求 A2 を指定した。入金番号 IN。",
			"F-28 AO 2000 A2",
			"IN cash AO 2000 A2",
			"F-28 = Post Incoming Payments。今回は入金をいったん独立の明細にし、次に手動消込を行う。",
		),
		inspect(
			"得意先の未消込明細",
			"AO に残る同額請求と入金を照会する。",
			"FBL5N AO",
			"FBL5N は得意先明細。送金根拠と照合する。",
			"SELECT doc,party,amount FROM items WHERE account='1100' AND party='AO' ORDER BY doc",
		),
		post(
			"誤消込を再現",
			"練習用コピーで誤消込の訂正を経験する。先任者の入力記録「A1 と IN を対応、伝票 WR」。",
			"F-32 A1 IN",
			"WR clear A1 IN",
			"F-32 = Clear Customer。入金が確定していても、同額の相手を誤ることがある。",
		),
		post(
			"消込だけを解除",
			"送金通知は A2。実際の入金を残し、誤った消込 WR の関係を解除する。",
			"FBRA WR",
			"RESET reset WR",
			"FBRA の only resetting を練習する。銀行の着金はそのまま残る。",
		),
		post(
			"正しい請求を消し込む",
			"通知が指定した A2 と IN を対応させる。",
			"F-32 A2 IN",
			"YES clear A2 IN",
			"請求と同じ額でも、相手を特定できる証憑が必要。",
		),
		post(
			"重複費用を取り消す",
			"別件の銀行手数料について、原証憑は一件、元帳には二件。重複伝票 DUP を通常取消する。",
			"FB08 DUP",
			"FIX reverse DUP",
			"FB08 は未消込の対象会計伝票そのものを取り消す。元伝票を残して反対仕訳を生成する。",
		),
		exact(
			"未決済の請求番号を引き継ぐ",
			"正しい消込を終えた後、AO に残る請求番号はどれか。",
			"伝票番号",
			"A1",
			"着金は一件、請求は二枚。送金通知が指定した A2 はすでに決済されている。",
		),
	];
}
function encodedBytes(bytes) {
	let parts = [];
	for (let i = 0; i < bytes.length; i += 16384)
		parts.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
	return btoa(parts.join(""));
}
function decodedBytes(text) {
	return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
async function digest(bytes) {
	const result = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(result), (x) =>
		x.toString(16).padStart(2, "0"),
	).join("");
}
function recoverySteps() {
	const event = "2026-07-31 F71 expense 650";
	return [
		step(
			"昨夜のバックアップを取る",
			"2026-07-30に引き継いだ預金10,000円の帳簿を FI0730 として保存する。別の当番の帳簿には触れない。",
			"BACKUP 名前",
			"SQLite の実バイト列と SHA-256 をこの演習に保存する。",
			async (raw, env) => {
				must(
					canon(raw) === "BACKUP FI0730",
					"バックアップ名を確認してください。",
				);
				const data = env.db.snapshot(),
					hash = await digest(data);
				return {
					backup: { data: encodedBytes(data), hash },
					message: "バックアップ取得。SHA-256 " + hash,
				};
			},
		),
		step(
			"翌日の手数料を転記",
			"2026-07-31、銀行通知F71。650円の引落を帳簿に記録する。",
			"POST 日付 ID expense 金額",
			"expense は手数料等の費用／預金。",
			(raw) => {
				must(canon(raw) === canon("POST " + event), "日付・伝票・円額を確認。");
				return {
					event,
					showDoc: "F71",
					message: "バックアップ以降の取引です。",
				};
			},
		),
		step(
			"復元テストを行う",
			"保管した FI0730 を演習接続に復元し、読み取れることを検査する。銀行通知F71は別途残っている。",
			"RESTORE 名前",
			"保管したバイト列を照合後、新しい SQLite 接続へ実際に読み込む。",
			async (raw, env) => {
				must(canon(raw) === "RESTORE FI0730", "対象バックアップを確認。");
				const data = decodedBytes(env.backup.data);
				must(
					(await digest(data)) === env.backup.hash,
					"保存時のハッシュと一致しません。",
				);
				return {
					restore: true,
					message:
						"元のバックアップのハッシュが一致。SQLiteの整合性と外部キーを検査して復元しました。",
				};
			},
		),
		step(
			"欠落した仕訳を特定",
			"documents を使い、復元した帳簿に ID が F71 の伝票が何件存在するか集計する。",
			"SELECT 文（SQLite）",
			"SELECT COUNT(*) FROM documents WHERE id='F71'。この結果と銀行通知を突き合わせる。",
			(raw, env) => {
				const verify = (db, n) => eq(sql(db, raw).rows, [[n]]);
				must(verify(env.db, 0), "F71 の存在件数を返してください。");
				const test = new Ledger(env.db.snapshot(), "");
				try {
					test.replay(event);
					must(
						verify(test, 1),
						"対象を変更すると件数が変わる集計にしてください。",
					);
				} finally {
					test.free();
				}
				return {
					grid: sql(env.db, raw),
					message: "復元点ではF71が欠落しています。",
				};
			},
		),
		step(
			"銀行通知から再記帳",
			"2026-07-31の銀行通知F71を復元済み帳簿へ反映する。",
			"POST 日付 ID expense 金額",
			"実在した業務事実に対応する同じIDを使う。",
			(raw) => {
				must(
					canon(raw) === canon("POST " + event),
					"元伝票と同じ日付・ID・金額を入力。",
				);
				return { event, showDoc: "F71", message: "復元点以降の仕訳を回復。" };
			},
		),
		step(
			"再開前の照合",
			"2026-07-31時点の預金残高を報告する。REPORT 2026-07-31 balance で調べられる。",
			"銀行残高（円）",
			"10,000円から650円の引落が一件。2026-07-30残高は元のまま。",
			(raw, env) => {
				const check = (date) =>
					report(env.db, date, "balance").rows.find((r) => r[1] === "Bank")[2];
				must(
					raw.trim() === check("2026-07-31") && check("2026-07-30") === "10000",
					"復元点と再処理後の残高を再照会してください。",
				);
				must(
					env.db.replay(event) === "posted 0, already posted 1",
					"再送の結果を確認してください。",
				);
				return {
					message: "復元点・修復後の残高・再送時の重複防止を検算しました。",
				};
			},
		),
	];
}
function transportSteps(seed) {
	const dd = "DEVK9" + String(10000 + (seed % 80000)),
		rp = "DEVK9" + String(10001 + (seed % 80000));
	const note =
		"STMS の import queue は対象システムごとの移送キュー。RC 0 は正常、4 は警告あり、8 は個別オブジェクトの移送失敗。検証済み要求と対象を照合する。IMPORT と TEST はこのゲームの操作表現。";
	return [
		named(
			"品質保証機の移送キュー",
			"承認票の対象は QAS。先行要求は DDIC 定義 " +
				dd +
				"、後続要求はその項目を読むレポート " +
				rp +
				"。品質保証機のキューを照会する。",
			"STMS QAS",
			note,
			"QAS キュー　" +
				rp +
				" レポート、" +
				dd +
				" 項目定義。キュー表示順と依存順を照合する。",
		),
		step(
			"依存する定義を先に取り込む",
			"QAS の演習キューで先に取り込む要求を選ぶ。",
			"IMPORT QAS 要求番号",
			note,
			(raw) => {
				if (canon(raw) === "IMPORT QAS " + rp)
					fail(
						"RC 0008　対象項目が未定義。インポートログを確認し、先行要求を特定してください。",
					);
				must(
					canon(raw) === "IMPORT QAS " + dd,
					"承認された対象と先行要求を確認。",
				);
				return {
					message: "QAS　" + dd + "　RC 0000。DDIC 項目が有効になりました。",
				};
			},
		),
		exact(
			"レポートを検証環境に反映",
			"先行要求は正常。続いてレポートをQASへ取り込む。",
			"IMPORT QAS 要求番号",
			"IMPORT QAS " + rp,
			note,
			"RC 0004。対象は取り込み済み。翻訳テキストについて警告あり。ログを調査する。",
		),
		named(
			"警告を判断する",
			"レポートの移送ログを開き、RC 4 の理由を確認する。",
			"LOG " + rp,
			note,
			"未使用の別言語テキストが欠落。日本語・英語の表示を検証し、FIの明細抽出テストを行うことで合意。",
		),
		step(
			"既知の仕訳で受入テスト",
			"QAS の伝票 BK-731 の明細数と符号付き合計を SQL で検査する。二列で返す。",
			"SELECT 文（SQLite）",
			"SELECT COUNT(*),SUM(HSL) FROM ACDOCA WHERE LAB_ID='JV-731'。伝票番号や勘定を絞ってもよい。",
			(raw, env) => {
				const result = sql(env.db, raw);
				must(
					eq(result.rows, [[2, 0]]),
					"期待する明細は二行、貸借合計は零です。",
				);
				const empty = openLedger(baseSeed);
				try {
					const no = sql(empty, raw).rows;
					must(
						eq(no, [[0, null]]) || eq(no, [[0, 0]]),
						"帳簿が変われば結果も変わる検算を書いてください。",
					);
				} finally {
					empty.free();
				}
				return {
					grid: result,
					message:
						"明細抽出を確認。警告の範囲・試験結果をリリース担当へ引き継ぎます。",
				};
			},
		),
		exact(
			"運用引継票",
			"検証したシステム、後続要求番号、警告を含む結果コードを引き継ぐ。",
			"システム 要求番号 RC（4桁）",
			"QAS " + rp + " 0004",
			"本番移送の承認根拠にQASの対象・順序・ログ・業務テスト結果を残す。",
		),
	];
}

// Open the operating company's ledger and the header company's ledger separately.
function poolOpening(amount) {
	return [
		"2026-10-30 OPEN capital " + amount,
		"2026-10-30 ST0 bank-line OCT30 IN " + amount,
		"2026-10-30 M0 reconcile ST0 OPEN",
	];
}
function poolSteps(seed) {
	const sweep = 80000 + 1000 * (seed % 9),
		target = 20000,
		header = 30000,
		plant = target + sweep;
	const refs =
		"価値日 2026-10-31、JPY、工場 PLANT と親会社 HQ。SW-31 は同じ銀行指図を示す。開始時の会社間貸借はゼロ。";
	function posting(title, brief, company, id, body, help) {
		return step(title, brief, "法人 業務コマンド 引数", help, (raw) => {
			must(
				canon(raw) === canon(company + " " + body),
				"法人、方向、相手先・参照と金額を原票と照合してください。",
			);
			return {
				company,
				event: "2026-10-31 " + id + " " + body,
				showDoc: id,
				message: company + " の帳簿に " + id + " を記録しました。",
			};
		});
	}
	return [
		exact(
			"プール契約を確認する",
			"ドイツ向け Public Edition 2U8。会社が管理するプールでヘッダ・子口座・振替方向を設定するアプリIDは。",
			"Fiori アプリ ID",
			"F3266A",
			"Manage Cash Pools (Version 2) = F3266A。HQ がヘッダ、PLANT が子、JPY、双方向。子の目標残高20,000円。",
		),
		{
			proposalDay: "2026-10-30",
			...exact(
				"振替案を求める",
				"工場残高 " +
					plant +
					" 円、目標 " +
					target +
					" 円。親は " +
					header +
					" 円。限度額・手数料なし。資金集中のアプリID、送金元、送金先、円額を入力する。",
				"アプリID 送金元 送金先 円額",
				"F3265 PLANT HQ " + sweep,
				"Manage Cash Concentration = F3265。目標より多い分を子口座からヘッダ口座へ振り替える。提案だけでは銀行残高は変わらない。",
			),
		},
		exact(
			"片側の銀行通知",
			"工場口座で SW-31 の引落を確認。親口座の明細は未着。再送 RESEND と銀行への照会 TRACE のどちらを選ぶか。",
			"対応",
			"TRACE",
			refs + " 同じ指図の再送を保留し、着金と仕向銀行の受付を照会する。",
		),
		posting(
			"工場の貸付を記帳",
			"出金通知 SW-31、JPY " +
				sweep +
				"。契約では工場が親会社に新規で貸し付ける。",
			"PLANT",
			"SWEEP",
			"pool-lend HQ SW-31 " + sweep,
			"法人 pool-lend 借手 銀行参照 円額。貸方は工場の預金、借方は親会社への貸付金。",
		),
		posting(
			"親会社の着金を記帳",
			"親口座に同一価値日で SW-31 の入金 " +
				sweep +
				" 円を確認した。親会社で対応する新規借入を記帳する。",
			"HQ",
			"SWEEP",
			"pool-borrow PLANT SW-31 " + sweep,
			"法人 pool-borrow 貸手 銀行参照 円額。親会社の借方は預金、貸方は工場からの借入金。",
		),
		posting(
			"工場の出金明細",
			"工場口座の銀行明細 SW-31 に DBIT " +
				sweep +
				" 円。工場の照合用明細を入力する。",
			"PLANT",
			"ST31",
			"bank-line SW-31 OUT " + sweep,
			"法人 bank-line 銀行参照 INまたはOUT 円額。この明細の受付番号は ST31。",
		),
		posting(
			"親会社の入金明細",
			"親口座の銀行明細 SW-31 に CRDT " +
				sweep +
				" 円。親の照合用明細を入力する。",
			"HQ",
			"ST31",
			"bank-line SW-31 IN " + sweep,
			"法人 bank-line 銀行参照 INまたはOUT 円額。会社別の帳簿に同じ振替参照を残す。",
		),
		posting(
			"工場の銀行照合",
			"子会社で明細 ST31 を資金集中伝票 SWEEP に照合する。",
			"PLANT",
			"MATCH",
			"reconcile ST31 SWEEP",
			"法人 reconcile 明細ID 会計伝票ID。照合自体に金額仕訳はない。",
		),
		posting(
			"親会社の銀行照合",
			"親会社で明細 ST31 を資金集中伝票 SWEEP に照合する。",
			"HQ",
			"MATCH",
			"reconcile ST31 SWEEP",
			"法人 reconcile 明細ID 会計伝票ID。片側の完了だけでは引継げない。",
		),
		step(
			"連結担当へ引き継ぐ",
			"子の預金、親の預金、相殺消去する会社間元本（片側の額）、グループ預金の四つを円で報告する。",
			"工場預金 親預金 消去元本 グループ預金",
			"PLANT REPORT または HQ REPORT で各帳簿の残高を照会できる。各法人に貸借一組が立つ。元本を利益に含めない。",
			(raw, env) => {
				function balance(ledger, code) {
					return sql(
						ledger,
						"SELECT coalesce(sum(amount),0) FROM lines WHERE account='" +
							code +
							"'",
					).rows[0][0];
				}
				const a = balance(env.db, "1000"),
					b = balance(env.peer, "1000"),
					loan = balance(env.db, "1160");
				must(
					loan === -balance(env.peer, "2160") &&
						[env.db, env.peer].every(
							(ledger) =>
								report(ledger, "2026-10-31", "bank").rows.length === 0,
						),
					"両社の貸借と未照合明細を確認してください。",
				);
				must(
					canon(raw) === [a, b, loan, a + b].join(" "),
					"預金は両口座を足し、貸付金と借入金の消去額は片側の額を取ります。",
				);
				return {
					message:
						"内部の貸借は " +
						loan +
						" 円ずつ消去。グループの預金は " +
						(a + b) +
						" 円、元本移動による損益は0円。",
				};
			},
		),
		exact(
			"別契約での翌日の判断",
			"別のグループで notional pooling を採用。銀行が合算残高による利息計算書だけを発行した。元本の振替として記帳する金額は。",
			"元本の円額",
			"0",
			"口座の元本は動かない。利息計算、実際の利払、貸借対照表上の表示は個別に検討する。",
		),
		exact(
			"利息計算書を検算する",
			"別の notional pool の残高は 900,000円と −535,000円。契約では正味の正残高に単利年率1%、Actual/365 Fixed。1日分の受取利息は。",
			"利息の円額",
			"10",
			"合算365,000円 × 0.01 × 1/365 ＝ 10円。この計算で両口座の元本は動かない。",
		),
		exact(
			"不足口座への対応",
			"目標20,000円に対し別の子口座は12,000円。契約の振替方向は子から親へのみ。親からの補填が必要な額と、この契約で実行できる補填額を答える。",
			"必要額 実行可能額",
			"8000 0",
			"差額は8,000円。逆方向を許す契約と資金の確認を経てから補填できる。",
		),
		{
			proposalDay: "2026-10-31",
			...step(
				"翌営業日の仕入に備える",
				"10月31日の照合後、翌営業日の目標を66,000円に引き上げる。契約は双方向、一回の下限10,000円、上限35,000円。振替案を計算し、送金元と送金先・振替額・なお不足する額を引き継ぐ。",
				"送金元会社 送金先会社 振替額 不足額",
				"上限に達すると一回の振替では目標に届かない。二社の振替後の見込残高と目標との差を確かめる。",
				(raw, env) => {
					const p = readCashProposal(env.db, env.peer, "2026-10-31", {
						direction: "both",
						target: "66000",
						minimum: "10000",
						maximum: "35000",
					});
					must(
						canon(raw) ===
							[
								"H001",
								"L001",
								-BigInt(p.signed_jpy),
								-BigInt(p.gap_after_jpy),
							].join(" "),
						"送金方向・一回の上限・振替後の不足額を見直してください。",
					);
					return {
						message:
							"振替案を引き継ぎました。次に必要なのは銀行の実行結果と両社の照合です。",
					};
				},
			),
		},
		{
			contractDay: "2026-11-01",
			...step(
				"十一月の口座条件を登録",
				"契約通知 NOV-26。11月1日から11月30日まで、親から子への補填のみ。子の目標66,000円、一回10,000円以上35,000円以下。台帳で十月契約の終了日を確認し、新しい条件を登録する。",
				"画面で登録、または F3266A 参照 開始日 終了日 方向 目標 下限 上限",
				"期間の両端を含む。親から子は down、子から親は up、双方向は both。マスタの保存と資金の振替は別の操作である。",
				(raw) => {
					must(
						canon(raw) ===
							"F3266A NOV-26 2026-11-01 2026-11-30 DOWN 66000 10000 35000",
						"通知の参照・期間・方向・金額と照合してください。",
					);
					return {
						message:
							"11月の補填条件を演習台帳に記録しました。10月31日の照会には十月の条件が適用されます。",
						grid: {
							columns: [
								"契約参照",
								"開始日",
								"終了日",
								"方向",
								"目標 JPY",
								"下限 JPY",
								"上限 JPY",
							],
							rows: [
								[
									"NOV-26",
									"2026-11-01",
									"2026-11-30",
									"親から子",
									"66000",
									"10000",
									"35000",
								],
							],
						},
					};
				},
			),
		},
		{
			transferDay: "2026-11-01",
			...step(
				"銀行へ回付する支払依頼を起こす",
				"資金担当から指図 TOP-1101 が届いた。11月1日付で親から工場へ35,000円の銀行振替を依頼する。下欄で依頼を登録し、戻った依頼番号を控える。両社とも銀行通知はまだ受領していない。",
				"画面で登録、または F0691 指図参照 振替予定日 支払会社 金額",
				"工場の不足を補填するので支払会社は H001、受取会社は L001。依頼受付と銀行による実行の証拠は別々に残る。",
				(raw) => {
					const [code, ref, day, payer, amount, ...rest] =
						canon(raw).split(" ");
					must(
						code === "F0691" &&
							!rest.length &&
							ref === "TOP-1101" &&
							day === "2026-11-01" &&
							payer === "H001" &&
							amount &&
							/^0*35000$/.test(amount),
						"指図の参照・日付・支払会社・円額を確認してください。",
					);
					const row = nextTransferRequest(
						[],
						{ ref, day, payer, amount },
						null,
					);
					return {
						message: "演習台帳で支払依頼 " + row.id + " を受け付けました。",
						grid: {
							columns: [
								"依頼番号",
								"支払会社",
								"受取会社",
								"振替予定日",
								"依頼額 JPY",
							],
							rows: [[row.id, row.payer, row.receiver, row.day, row.amount]],
						},
					};
				},
			),
		},
		exact(
			"入出金の確認を引き継ぐ",
			"銀行担当から「着金したか」と聞かれた。先ほどの依頼番号と、この依頼だけを根拠に預金に記帳できる合計額を答えよ。",
			"依頼番号 円額",
			"PR-000001 0",
			"両社ともこの時点の預金仕訳は0円。銀行での実行を主張するには支払側の出金と受取側の入金を調べる。",
		),
		step(
			"支払会社で依頼をリリースする",
			"親会社の資金担当に11月1日付の承認が届いた。35,000円の工場向け支払依頼を、依頼番号と支払会社を照合してリリースせよ。銀行通知はまだ届いていない。",
			"RELEASE 依頼番号 支払会社 リリース日",
			"支払会社は H001。入力例の RELEASE はこの演習の操作名である。通常業務では F0691 の明細から同じ処理を行う。",
			(raw) => {
				const [verb, id, company, day, ...rest] = canon(raw).split(" ");
				must(
					verb === "RELEASE" &&
						id === "PR-000001" &&
						day === "2026-11-01" &&
						!rest.length,
					"受付番号と承認通知の日付を照合してください。",
				);
				const row = { id, payer: "H001", createdOn: "2026-11-01" };
				const release = nextTransferRelease([], row, company, day);
				return {
					message:
						"資金担当が依頼をリリースしました。工場の購買担当から着金状況の問い合わせです。",
					grid: {
						columns: [
							"依頼番号",
							"処理状況",
							"リリース日",
							"支払実行記録",
							"受取口座の入金証憑",
						],
						rows: [
							[release.request, "Released", release.day, "なし", "未受領"],
						],
					},
				};
			},
		),
		exact(
			"工場から着金の問い合わせ",
			"親から「依頼のリリース完了」と連絡があった。いま確認できる処理状況を英語で、次に照会する受取口座と指図参照を続けて答えよ。",
			"処理状況 受取口座 指図参照",
			"RELEASED L001-JPY TOP-1101",
			"支払実行を示す記録はまだない。工場口座の入金は L001-JPY の銀行明細で TOP-1101 の参照・金額・向きを確かめる。",
		),
	];
}

const evidenceInstruction = {
	ref: "TOP-1101",
	payer: "H001",
	receiver: "L001",
	amount: "35000",
};
function transferEvidenceSteps() {
	function receipt(code, day, company) {
		return step(
			code + " の銀行通知を取り込む",
			code +
				"-JPY の明細表104が " +
				day +
				" に届いた。対象会社とファイルを指定して取り込み、二件の銀行参照と指図参照を読み取る。",
			company + " IMPORT transfer-" + code + ".xml",
			"額の等しい二行を銀行側の参照番号で区別し、それぞれの EndToEndId を読む。",
			(raw, env) => {
				must(
					canon(raw) === company + " IMPORT TRANSFER-" + code + ".XML",
					"会社と受領したファイル名を確認してください。",
				);
				const result = JSON.parse(
					(code === "H001" ? env.peer : env.db).change(
						"/api/bank-file",
						JSON.stringify({
							day,
							xml: book.transfer_statements[code],
							commit: false,
						}),
					),
				);
				const [statement] = groupBankStatements(result.entries);
				return {
					company,
					event: result.event,
					message: day + " 受領　" + statement.statement_id,
					grid: {
						columns: ["銀行参照", "EndToEndId", "明細行の増減"],
						rows: statement.items.map((r) => [
							r.bank_ref,
							r.transactionIds.join(" ／ "),
							displayYen(r.signed_JPY),
						]),
					},
				};
			},
		);
	}
	function trace(day, title, question) {
		return {
			evidenceDay: day,
			...step(
				title,
				question,
				"支払側の銀行参照 受取側の銀行参照（未提示は PENDING）",
				"TOP-1101 を指定した行を各社の明細で調べる。示されていない側の銀行参照を推定しない。",
				(raw, env) => {
					const sides = [
						["H001", env.peer],
						["L001", env.db],
					].map(([code, ledger]) =>
						transferEvidenceItems(ledger, day, evidenceInstruction, code),
					);
					const expected = sides.map((rows) =>
						rows.length ? rows[0].reference : "PENDING",
					);
					must(
						canon(raw) === expected.join(" "),
						"銀行参照、指図参照、取込基準日をもう一度確認してください。",
					);
					return {
						message:
							day +
							" 時点の証跡　" +
							expected.join(" ／ ") +
							"。照会による追加の預金仕訳は0件です。",
					};
				},
			),
		};
	}
	return [
		receipt("H001", "2026-11-01", "HQ"),
		trace(
			"2026-11-01",
			"工場からの着金照会に答える",
			"11月1日に受領した通知から TOP-1101 に対応する出金・入金を報告する。工場からは明細表がまだ届いていない。",
		),
		receipt("L001", "2026-11-02", "PLANT"),
		trace(
			"2026-11-02",
			"翌日の受取通知を突き合わせる",
			"翌日、工場から二件の入金が届いた。TOP-1101 の両側の銀行参照を答えよ。照会基準日を前日に戻すと何が見えなくなるかも確かめよ。",
		),
	];
}

function poolReturnSteps() {
	const date = "2026-11-01";
	const docNote =
		"親会社の返済通知 RET-01 は原振替 SW-31B を指定。元本35,000円、利息と手数料はゼロ。両社の内部伝票番号は異なる。";
	function enterReturn(company, kind) {
		return step(
			company + " の返済伝票",
			docNote +
				" 自社の台帳の元伝票を選び、" +
				(company === "HQ" ? "親からの出金" : "工場への入金") +
				"を記帳する。",
			"法人 " + kind + " 元伝票 振替参照 円額",
			"LOANS " +
				company +
				" 2026-10-31 で元伝票を確認できる。返済では貸手は貸付金を貸記し、借手は借入金を借記する。",
			(raw, env) => {
				const [entity, verb, loan, ref, amount, ...extra] = tokens(canon(raw));
				must(
					entity === company &&
						verb === kind.toUpperCase() &&
						ref === "RET-01" &&
						amount === "35000" &&
						!extra.length,
					"法人・操作・返済指図の参照と金額を確認してください。",
				);
				const ledger = company === "HQ" ? env.peer : env.db,
					event =
						date + " RETURN " + kind + " " + loan + " " + ref + " " + amount;
				const preview = new Ledger(ledger.snapshot(), "");
				try {
					preview.replay(event);
					const grid = report(preview, date, "pool-loans"),
						row = grid.rows.find((r) => r[0] === loan);
					if (row[3] !== "SW-31B")
						return {
							stay: true,
							grid,
							message:
								"試算のみ。" +
								row[3] +
								" の元本が " +
								row[6] +
								" 円に減りましたが、通知の原振替は SW-31B です。元の帳簿を保ちました。",
						};
				} finally {
					preview.free();
				}
				return {
					event,
					company,
					showDoc: "RETURN",
					message: "返済先の原振替と銀行通知を照合しました。",
				};
			},
		);
	}
	return [
		step(
			"親会社の借入を照会",
			"朝の引継ぎ。10月末、工場からの借入は二件あり、額は同じ。HQ の2026-10-31現在の貸借台帳を開く。",
			"LOANS HQ YYYY-MM-DD",
			docNote,
			(raw, env) => {
				must(
					canon(raw) === "LOANS HQ 2026-10-31",
					"法人と基準日を確認してください。",
				);
				return { grid: report(env.peer, "2026-10-31", "pool-loans") };
			},
		),
		enterReturn("HQ", "pool-repay"),
		enterReturn("PLANT", "pool-collect"),
		...["HQ", "PLANT"].map((company) =>
			step(
				company + " の振替明細を照合",
				"返済通知 RET-01 の元本は35,000円。自社の銀行照合表を開き、まだ照合されていない銀行明細と会計伝票のIDを選ぶ。",
				"法人 reconcile 銀行明細ID 会計伝票ID",
				"BANK HQ または BANK PLANT で照合表を開く。親の銀行参照は DEBIT-48、工場は CREDIT-91。案件 RET-01 の価値日・相手口座・金額も一致する。",
				(raw) => {
					must(
						canon(raw) === company + " RECONCILE STRET RETURN",
						"該当法人の銀行明細と仕訳を指定してください。",
					);
					return {
						company,
						event: date + " MRET reconcile STRET RETURN",
						message: company + " の照合を記録しました。",
					};
				},
			),
		),
		step(
			"元本を基準日別に引き継ぐ",
			"SW-31B の10月末元本と2026-11-01残元本、2026-11-01の二件の残元本合計を答える。",
			"月末 当日 二件合計",
			"LOANS HQ 2026-11-01 または LOANS PLANT 2026-10-31 で台帳を再照会できる。",
			(raw, env) => {
				const totals = (ledger, asOf) => {
					const rows = report(ledger, asOf, "pool-loans").rows;
					return [
						Number(rows.find((r) => r[3] === "SW-31B")[6]),
						rows.reduce((sum, r) => sum + Number(r[6]), 0),
					];
				};
				const [prior] = totals(env.db, "2026-10-31"),
					now = totals(env.db, date);
				must(
					eq(now, totals(env.peer, date)) &&
						[env.db, env.peer].every(
							(l) => report(l, date, "bank").rows.length === 0,
						),
					"両社の台帳と未照合明細を確認してください。",
				);
				must(
					canon(raw) === [prior, ...now].join(" "),
					"元本の原振替と基準日をもう一度照合してください。",
				);
				return {
					grid: report(env.db, date, "pool-loans"),
					message:
						"二社の残元本が一致しました。親の預金は75,000円、工場は55,000円です。",
				};
			},
		),
	];
}
