// The training scheduler advances only when the operator advances its displayed clock.
// Job administration has its own register; a report reads the company's ledger.
const schedulerKey = "basis/jobs/QAS/200";
const firstJobTime = "2026-07-31T08:00";
const jobPrograms = {
	ZFI_TRIAL: "試算表",
	ZFI_OPEN: "取引先の未消込明細",
	ZFI_CLOSED: "月末締めの確認",
};
function jobTime(value) {
	const [day, time] = value.split("T");
	return (
		value.length === 16 &&
		calendarDate(day) &&
		/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
	);
}
function scheduledState(events) {
	const jobs = new Map();
	let clock = firstJobTime;
	for (const event of events) {
		if (event.kind === "define") {
			jobs.set(event.count, {
				...event,
				status: event.due ? "Released" : "Planned",
				log: [],
				outputs: [],
			});
		} else if (event.kind === "release") {
			Object.assign(jobs.get(event.count), {
				status: "Released",
				due: event.due,
				released: event.at,
			});
		} else if (event.kind === "advance") clock = event.at;
		for (const result of event.results || [])
			Object.assign(jobs.get(result.count), result);
	}
	return { jobs, clock };
}
function defineScheduledJob(events, input) {
	const { jobs, clock } = scheduledState(events);
	if ([...jobs.values()].some((j) => j.token === input.token)) return null;
	const name = canon(input.name);
	must(
		/^[A-Z0-9_][A-Z0-9_. -]{0,31}$/.test(name),
		"ジョブ名は32文字以内の英数字・空白・ドット・ハイフン・下線で入力してください。",
	);
	must(
		calendarDate(input.keyDay) && Object.hasOwn(companies, input.company),
		"会社と基準日を確認してください。",
	);
	must(
		["SM36", "F1240"].includes(input.origin) &&
			input.steps.length &&
			input.steps.every((s) => Object.hasOwn(jobPrograms, s)),
		"プログラムを選んでください。",
	);
	const count = String(80000001 + jobs.size);
	return {
		kind: "define",
		at: clock,
		count,
		name,
		token: input.token,
		origin: input.origin,
		company: input.company,
		keyDay: input.keyDay,
		variant:
			input.origin === "SM36"
				? input.company + "_" + input.keyDay.replaceAll("-", "")
				: null,
		steps: input.steps.slice(),
	};
}
function executeScheduledJob(job, at, getLedger) {
	const log = [],
		outputs = [];
	const time = at.slice(11) + ":00";
	const ledger = getLedger(job.company);
	let status = "Finished";
	for (const [i, program] of job.steps.entries()) {
		const n = String(i + 1).padStart(2, "0");
		log.push([
			time,
			"I",
			n,
			program + " 開始　" + job.company + " ／ 基準日 " + job.keyDay,
		]);
		if (program === "ZFI_CLOSED") {
			const closed = sql(
				ledger,
				"SELECT last_day,closing_doc FROM periods WHERE last_day>='" +
					job.keyDay +
					"' AND last_day<='" +
					at.slice(0, 10) +
					"' ORDER BY last_day LIMIT 1",
			).rows[0];
			if (!closed) {
				status = "Canceled";
				log.push([
					time,
					"A",
					n,
					"指定日を含む締め伝票がありません。後続ステップの処理を打ち切りました。",
				]);
				break;
			}
			log.push([time, "S", n, "締め伝票 " + closed[1] + " を確認"]);
		} else {
			const grid = report(
				ledger,
				job.keyDay,
				program === "ZFI_TRIAL" ? "trial" : "open",
			);
			const id = job.count + n;
			outputs.push({ id, program, grid });
			log.push([
				time,
				"S",
				n,
				"帳票 " + id + " を出力　" + grid.rows.length + " 行",
			]);
		}
	}
	return { count: job.count, executed: at, status, log, outputs };
}
function releaseScheduledJob(events, count, when, immediate, getLedger) {
	const { jobs, clock } = scheduledState(events),
		job = jobs.get(count);
	must(job, "実行番号を選んでください。");
	const due = immediate ? clock : when;
	if (job.status !== "Planned") {
		must(job.due === due, "このジョブの開始条件はすでに確定しています。");
		return null;
	}
	must(
		jobTime(due) && due >= clock,
		"開始日時は教材時計以降を日本標準時で指定してください。",
	);
	return {
		kind: "release",
		count,
		at: clock,
		due,
		results: due === clock ? [executeScheduledJob(job, clock, getLedger)] : [],
	};
}
function advanceJobTime(events, at, getLedger) {
	const { jobs, clock } = scheduledState(events);
	must(jobTime(at) && at >= clock, "教材時計は現在時刻以降に進めてください。");
	if (at === clock) return null;
	const due = [...jobs.values()]
		.filter((j) => j.status === "Released" && j.due <= at)
		.sort(
			(a, b) => a.due.localeCompare(b.due) || a.count.localeCompare(b.count),
		);
	// Each due job is actually run now, at the displayed dispatch time. A late
	// dispatch never fabricates an earlier snapshot of the book.
	return {
		kind: "advance",
		at,
		results: due.map((job) => executeScheduledJob(job, at, getLedger)),
	};
}
function scheduledMonitorRun(j) {
	const stamp = j.executed || j.due || j.at;
	return {
		name: j.name,
		count: j.count,
		day: stamp.slice(0, 10),
		time: stamp.slice(11) + ":00",
		status: j.status,
		user: "LAB_BATCH",
		server: j.executed ? "QAS-01" : "—",
		steps: j.steps.map((program, i) => ({
			number: String(i + 1).padStart(2, "0"),
			program,
			variant: [j.variant, j.company, j.keyDay].filter(Boolean).join(" ／ "),
		})),
		log: j.log,
		outputs: j.outputs,
		job: j,
	};
}
async function changeScheduledJobs(change) {
	return exclusiveBook(async () => {
		const books = companyStore
			? await accessCompanyBooks(Object.keys(companies))
			: temporaryEvents;
		const ledgers = new Map();
		const getLedger = (company) => {
			if (!ledgers.has(company))
				ledgers.set(company, companyLedger(company, books?.[company] || []));
			return ledgers.get(company);
		};
		try {
			let added;
			const events = await deskRegister(schedulerKey, (rows) => {
				added = change(rows, getLedger);
				return added;
			});
			if (added) notifyRegisterChange(schedulerKey, events.length);
			return { events, added };
		} finally {
			for (const ledger of ledgers.values()) ledger.free();
		}
	});
}
function appendJobOutput(parent, output) {
	const block = element("div", "");
	block.className = "grid-scroll";
	parent.append(
		element("h5", "帳票 " + output.id + "　" + jobPrograms[output.program]),
		block,
	);
	if (output.program === "ZFI_TRIAL") {
		const bank = gridRows(output.grid).find((row) => row.code === "1000");
		if (bank)
			block.append(
				element(
					"p",
					"1000 預金　借方残高 " +
						displayYen(bank.debit_balance) +
						" ／ 貸方残高 " +
						displayYen(bank.credit_balance),
				),
			);
	}
	drawGrid(output.grid, block);
}

async function scheduledDesk(target, code, initial = "") {
	const shell = element("section", ""),
		definitions = element("div", ""),
		monitor = element("div", "");
	shell.className = "scheduler-desk";
	target.replaceChildren(shell);
	const isFiori = code === "F1240",
		origin = isFiori ? "F1240" : "SM36";
	const status = element("p", "");
	status.setAttribute("role", "status");
	const clock = element("strong", ""),
		panel = element("details", "");
	panel.className = "scheduler-control";
	panel.open = code === "SM36";
	panel.append(
		element(
			"summary",
			isFiori
				? "業務ジョブを計画する"
				: code === "SM37"
					? "開始条件・教材時計"
					: "ジョブの定義・開始条件・教材時計",
		),
		clock,
	);
	panel.append(
		element(
			"p",
			"日本標準時（JST）。この端末では教材時計を進めると、開始条件を満たしたジョブがその時点の帳簿を使って動きます。",
		),
	);
	const currentCompany = companyCode;
	if (code === "SM36")
		shell.append(element("h3", "SM36　バックグラウンドジョブの定義"));
	shell.append(panel, status, monitor);
	let state = { clock: firstJobTime, jobs: new Map() },
		readVersion = 0,
		appliedLength = -1,
		working = false,
		token = handbookId(),
		selected = "";
	function selectField(parent, label, options) {
		const input = element("select", "");
		input.setAttribute("aria-label", label);
		for (const [value, text] of options) input.add(new Option(text, value));
		parent.append(glossaryField(label, input));
		return input;
	}
	function field(parent, label, value, max) {
		const input = element("input", "");
		input.value = value;
		input.required = true;
		input.autocomplete = "off";
		if (max) input.maxLength = max;
		input.setAttribute("aria-label", label);
		parent.append(glossaryField(label, input));
		return input;
	}
	function submit(form, label, action) {
		const button = element("button", label);
		button.type = "submit";
		form.append(button);
		form.onsubmit = async (e) => {
			e.preventDefault();
			if (working) return;
			button.disabled = true;
			working = true;
			try {
				const result = await action();
				if (!shell.isConnected) return;
				++readVersion;
				update(result.events);
				status.textContent = result.message;
				if (result.added) playDeskSound("confirmed");
			} catch (err) {
				if (shell.isConnected) status.textContent = err.message || String(err);
			} finally {
				working = false;
				button.disabled = false;
			}
		};
	}
	const definition = element("form", "");
	definition.className = "guide-entry";
	const name = field(definition, "ジョブ名", "", 32);
	const programs = Object.entries(jobPrograms).map(([id, label]) => [
		id,
		id + "　" + label,
	]);
	const first = selectField(
		definition,
		isFiori ? "ジョブテンプレート" : "ステップ 01 のプログラム",
		programs,
	);
	const second = isFiori
		? null
		: selectField(definition, "ステップ 02 のプログラム", [
				["", "追加しない"],
				...programs,
			]);
	const savedVariant = isFiori
		? null
		: selectField(definition, "保存済みバリアント", []);
	const keyDay = field(definition, "帳票の基準日", workDate(), 10);
	function variants() {
		if (!savedVariant) return;
		const prior = savedVariant.value;
		savedVariant.replaceChildren(new Option("会社と基準日を指定", ""));
		const variants = new Map();
		for (const j of state.jobs.values())
			if (
				j.origin === "SM36" &&
				j.company === currentCompany &&
				j.steps.includes(first.value)
			)
				variants.set(j.variant, j.keyDay);
		for (const [name, date] of variants)
			savedVariant.add(new Option(name, date));
		if ([...savedVariant.options].some((o) => o.value === prior))
			savedVariant.value = prior;
	}
	if (savedVariant) {
		first.onchange = variants;
		savedVariant.onchange = () => {
			if (savedVariant.value) keyDay.value = savedVariant.value;
		};
		keyDay.oninput = () => {
			savedVariant.value = "";
		};
	}
	definitions.append(
		element("h4", isFiori ? "テンプレートから登録" : "ステップとバリアント"),
		element(
			"p",
			"会社 " +
				currentCompany +
				(isFiori
					? "。会社と基準日がこの実行のパラメータです。"
					: "。会社と基準日を固定値の選択バリアント（例 L001_20260731）として記録します。同じプログラムの次の実行で呼び出せます。"),
		),
		definition,
	);
	const conditionOptions = [
		["date", "Date/Time　日時指定"],
		["immediate", "Immediate　即時"],
	];
	const appCondition = isFiori
		? selectField(definition, "開始条件", conditionOptions)
		: null;
	const appDue = isFiori
		? field(definition, "開始日時（JST）", firstJobTime, 16)
		: null;
	if (isFiori)
		appCondition.onchange = () => {
			appDue.disabled = appCondition.value === "immediate";
		};
	submit(
		definition,
		isFiori ? "スケジュールを登録" : "定義を保存",
		async () => {
			const input = {
				token,
				name: name.value,
				company: currentCompany,
				keyDay: keyDay.value.trim(),
				origin,
				steps: [first.value, second?.value].filter(Boolean),
			};
			const result = await changeScheduledJobs((rows, getLedger) => {
				const job = defineScheduledJob(rows, input);
				if (!job || !isFiori) return job;
				const schedule = releaseScheduledJob(
					[...rows, job],
					job.count,
					appDue.value.trim(),
					appCondition.value === "immediate",
					getLedger,
				);
				return { ...job, due: schedule.due, results: schedule.results };
			});
			const row = result.events.find(
				(e) => e.kind === "define" && e.token === input.token,
			);
			selected = row.count;
			token = handbookId();
			name.value = "";
			return {
				...result,
				message: isFiori
					? "登録しました　" + row.name + " ／ 実行番号 " + row.count
					: "Planned　" +
						row.name +
						" ／ 実行番号 " +
						row.count +
						"。開始条件を指定してリリースしてください。",
			};
		},
	);
	const release = element("form", "");
	release.className = "guide-entry";
	const pending = selectField(release, "リリースする実行番号", []);
	const condition = selectField(release, "開始条件", [
		["date", "Date/Time　日時指定"],
		["immediate", "Immediate　即時"],
	]);
	const due = field(release, "開始日時（JST）", firstJobTime, 16);
	condition.onchange = () => {
		due.disabled = condition.value === "immediate";
	};
	submit(release, "開始条件を確定してリリース", async () => {
		const id = pending.value,
			when = due.value.trim(),
			now = condition.value === "immediate";
		const result = await changeScheduledJobs((events, ledger) =>
			releaseScheduledJob(events, id, when, now, ledger),
		);
		return {
			...result,
			message:
				"実行番号 " +
				id +
				"　" +
				scheduledState(result.events).jobs.get(id).status,
		};
	});
	const releaseTitle = element("h4", "開始条件");
	if (code !== "SM37") panel.append(definitions);
	if (!isFiori) panel.append(releaseTitle, release);
	const dispatch = element("form", "");
	dispatch.className = "guide-entry";
	const advance = field(dispatch, "進める日時（JST）", firstJobTime, 16);
	submit(dispatch, "教材時計を進めて実行", async () => {
		const result = await changeScheduledJobs((events, ledger) =>
			advanceJobTime(events, advance.value.trim(), ledger),
		);
		return {
			...result,
			message:
				"教材時計 " +
				scheduledState(result.events).clock +
				" JST　今回の実行 " +
				(result.added?.results.length || 0) +
				" 件",
		};
	});
	panel.append(
		element("h4", "時刻を進める"),
		element(
			"p",
			"日時は YYYY-MM-DDTHH:MM の形で入力します。例　2026-08-01T07:00",
		),
		dispatch,
	);
	if (code === "SM36")
		addButton(shell, "SM37 で実行履歴を開く", () =>
			runCompany("SM37 " + (selected || "")),
		);
	else if (code === "SM37")
		addButton(shell, "SM36 で定義を開く", () => runCompany("SM36"));
	let setRuns;
	if (code === "SM37")
		setRuns = showJobMonitor(
			monitor,
			basisLogbook(saved.seed).runs,
			initial,
			(id) => runCompany("SP01 " + id),
		);
	if (isFiori) setRuns = applicationJobsDesk(monitor);
	function update(events) {
		if (events.length < appliedLength) return;
		appliedLength = events.length;
		const previousClock = state.clock;
		state = scheduledState(events);
		variants();
		clock.textContent = "現在の教材時計　" + state.clock + " JST";
		if (appDue && (!appDue.value || appDue.value === previousClock))
			appDue.value = state.clock;
		if (!due.value || due.value === previousClock) due.value = state.clock;
		if (!advance.value || advance.value === previousClock)
			advance.value = state.clock;
		const old = selected || pending.value;
		pending.replaceChildren();
		const jobs = [...state.jobs.values()].filter((j) => j.origin === origin);
		for (const j of jobs.filter(
			(j) => j.status === "Planned" && j.company === currentCompany,
		))
			pending.add(new Option(j.count + "　" + j.name, j.count));
		if ([...pending.options].some((o) => o.value === old)) pending.value = old;
		release.hidden = !pending.options.length;
		releaseTitle.hidden = release.hidden;
		if (code === "SM37")
			setRuns([
				...jobs.reverse().map(scheduledMonitorRun),
				...basisLogbook(saved.seed).runs,
			]);
		else if (isFiori) setRuns(jobs.reverse());
	}
	pending.onchange = () => {
		selected = pending.value;
	};
	const refresh = async () => {
		const version = ++readVersion;
		try {
			const rows = await deskRegister(schedulerKey);
			if (shell.isConnected && version === readVersion) update(rows);
		} catch (err) {
			if (shell.isConnected) status.textContent = err.message || String(err);
		}
	};
	target.refreshScheduledJobs = refresh;
	await refresh();
	if (code === "SM37" && shell.isConnected)
		monitor.querySelector("input")?.focus();
	else if (code === "SM36" && shell.isConnected) name.focus();
}

const schedulingLesson = [
	[
		"当直の仕事を定義する",
		"経理から、締めを確認したうえで工場 L001 の7月31日試算表を翌朝に出してほしいと依頼された。先に締めを検査し、その後に試算表を出す。",
		"SM36 FI_MORNING ZFI_CLOSED ZFI_TRIAL",
		"ジョブ名に続けて、処理する順にプログラム名を入力します。定義を保存した時点の状態は Planned です。",
	],
	[
		"朝の開始条件を設定する",
		"8月1日06:00 JST に実行できるよう、作成したジョブをリリースする。",
		"RELEASE 80000001 2026-08-01T06:00",
		"実行番号は同じ名前で登録した別の仕事を見分ける番号です。Released は開始条件が整うのを待つ状態です。",
	],
	[
		"開始一分前を観測する",
		"教材時計を05:59に進める。SM37 に結果がもうあるかを確認する。",
		"TICK 2026-08-01T05:59",
		"ジョブをリリースしても、開始時刻がまだなら帳票はできません。",
	],
	[
		"開始時刻のログを読む",
		"06:00 に時計を進めて実行する。ジョブログを開き、どのステップで止まったかを確認する。",
		"TICK 2026-08-01T06:00",
		"工場の7月の締め伝票は未登録です。ステップ01が失敗するとステップ02は実行されません。",
	],
	[
		"経理から依頼された速報を定義する",
		"経理から「正式な締めは未完了と承知しています。いまの帳簿の速報も一枚ください」と追加依頼が来た。同じジョブ名で速報用の試算表だけを定義する。",
		"SM36 FI_MORNING ZFI_TRIAL",
		"正式な締めの確認には最初のジョブログを残します。速報を作る別の実行には新しい番号が付きます。",
	],
	[
		"速報を即時実行する",
		"新しい番号のジョブを Immediate でリリースする。",
		"IMMEDIATE 80000002",
		"即時実行は現在の教材時計で処理します。元の Canceled の記録を表示して、二つの番号を区別しましょう。",
	],
	[
		"速報の帳票を開く",
		"SM37 のジョブログから速報の帳票番号を読み、SP01 でスプール依頼を指定して試算表を取り出す。",
		"SP01 8000000201",
		"Spool Request は印刷・表示用に保持した出力です。試算表では勘定1000が工場の預金です。",
	],
	[
		"実行番号を添えて答える",
		"経理へ、速報を出した実行番号と工場の預金の借方残高（円）を報告する。",
		"HANDOVER 80000002 99400",
		"口座開設時の100,000円から手数料600円を支払いました。正式な月末締めの確認には最初の実行番号を添えます。",
	],
];
function lessonJobEvent(events, raw, ledger) {
	const [op, value, ...rest] = tokens(canon(raw));
	if (op === "SM36")
		return defineScheduledJob(events, {
			origin: "SM36",
			name: value,
			token: "step-" + events.length,
			company: "L001",
			keyDay: day,
			steps: rest,
		});
	if (op === "RELEASE" || op === "IMMEDIATE")
		return releaseScheduledJob(
			events,
			value,
			rest[0],
			op === "IMMEDIATE",
			() => ledger,
		);
	return advanceJobTime(events, value, () => ledger);
}
function lessonJobState(inputs, ledger) {
	const events = [];
	for (const [i, raw] of inputs.entries()) {
		must(
			raw === schedulingLesson[i]?.[2] && i < 6,
			"保存したジョブ手順を確認してください。",
		);
		events.push(lessonJobEvent(events, raw, ledger));
	}
	return events;
}
function schedulingSteps() {
	return schedulingLesson.map(([title, brief, example, notes], i) => ({
		...step(
			title,
			brief,
			"運用コマンドと照会値",
			notes,
			(raw, env) => {
				const command = canon(raw),
					events = lessonJobState(env.jobInputs, env.db);
				const jobs = scheduledState(events).jobs;
				if (i === 7) {
					const run = jobs.get("80000002");
					const bank = gridRows(run.outputs[0].grid).find(
						(r) => r.code === "1000",
					);
					must(
						command === "HANDOVER " + run.count + " " + bank.debit_balance,
						"帳票の勘定1000の借方残高と実行番号を照合してください。",
					);
					return {
						message:
							"経理へ速報を引き渡しました。正式な締めの確認は実行番号80000001で中断しています。",
					};
				}
				must(
					command === example,
					"操作・実行番号・日時・プログラムの順を作業票と照合してください。",
				);
				if (i === 6)
					return {
						grid: jobs.get("80000002").outputs[0].grid,
						message: "速報の試算表　8000000201",
					};
				const event = lessonJobEvent(events, command, env.db);
				const after = scheduledState([...events, event]);
				return {
					jobInput: command,
					message: "教材時計 " + after.clock + " JST",
					grid: {
						columns: ["実行番号", "ジョブ名", "状態", "帳票数"],
						rows: [...after.jobs.values()].map((j) => [
							j.count,
							j.name,
							j.status,
							String(j.outputs.length),
						]),
					},
				};
			},
			example,
		),
		scheduleLesson: true,
	}));
}

async function spoolDesk(target, initial) {
	const panel = element("section", "");
	panel.className = "spool-desk";
	target.replaceChildren(panel);
	panel.append(
		element("h3", "SP01　スプール依頼"),
		element(
			"p",
			"SM36 のジョブが表示用に保存した帳票を、作成時の内容で照会します。日時は JST です。",
		),
	);
	const search = element("input", "");
	search.type = "search";
	search.value = initial;
	search.setAttribute("aria-label", "スプール依頼を検索");
	const count = element("p", "");
	count.setAttribute("role", "status");
	const list = element("div", ""),
		detail = element("div", "");
	panel.append(
		glossaryField("スプール依頼を検索", search),
		count,
		list,
		detail,
	);
	const drafts = new Map();
	const receipt = element("p", "");
	receipt.setAttribute("role", "status");
	panel.append(receipt);
	let register = [],
		selected = initial,
		outputs = [],
		revision = 0;
	function render() {
		const focusKey = detail.contains(document.activeElement)
			? document.activeElement.dataset.printFocus
			: null;
		list.replaceChildren();
		detail.replaceChildren();
		const word = canon(search.value);
		const visible = outputs.filter(({ job, spool }) =>
			[
				spool.id,
				job.name,
				job.count,
				job.company,
				spool.program,
				job.executed,
			].some((v) => canon(v).includes(word)),
		);
		count.textContent = visible.length + " 件";
		if (!outputs.length) {
			list.append(
				element(
					"p",
					"スプールは印刷用に保存した帳票の控えです。この練習システムには、SM36 のジョブから保存した帳票がまだありません。",
				),
			);
			const visit = element(
				"a",
				"保存済みの試算表で SP01 を体験する（別タブ）",
			);
			const url = new URL(location.href);
			url.search = new URLSearchParams({
				mode: "guide",
				station: "spool-delivery",
			}).toString();
			url.hash = "";
			visit.href = url.href;
			visit.target = "_blank";
			visit.rel = "noopener";
			list.append(visit);
			addButton(list, "SM36 で自分の帳票を予約する", () => runCompany("SM36"));
		} else if (!visible.length) {
			list.append(element("p", "この検索条件に一致する帳票がありません。"));
			addButton(list, "検索条件を消す", () => {
				search.value = "";
				selected = "";
				render();
				search.focus();
			});
		}
		for (const { job, spool } of visible) {
			const b = addButton(
				list,
				[spool.id, job.company, job.name, job.executed].join("　"),
				() => {
					selected = spool.id;
					render();
					detail.querySelector("h4").focus();
				},
			);
			b.dataset.spool = spool.id;
			if (spool.id !== selected) continue;
			const title = element("h4", "スプール依頼 " + spool.id);
			title.tabIndex = -1;
			detail.append(
				title,
				element(
					"p",
					"ジョブ " +
						job.name +
						" ／ 実行番号 " +
						job.count +
						" ／ ステップ " +
						spool.id.slice(-2) +
						" ／ 基準日 " +
						job.keyDay,
				),
			);
			if (!drafts.has(spool.id)) drafts.set(spool.id, {});
			spoolDeliveryPanel(
				detail,
				spool.id,
				printRequests(register, spool.id),
				drafts.get(spool.id),
				async (raw) => {
					const { added } = await changeScheduledJobs((events) =>
						spoolEvent(events, spool.id, raw),
					);
					await refresh();
					if (panel.isConnected && selected === spool.id)
						receipt.textContent = added
							? "処理履歴に記録しました。"
							: "同じ参照で登録済みです。";
				},
			);
			appendJobOutput(detail, spool);
			addButton(detail, "帳票一覧へ戻る", () => {
				selected = "";
				render();
				list.querySelector('[data-spool="' + spool.id + '"]')?.focus();
			});
		}
		if (focusKey)
			(
				Array.from(detail.querySelectorAll("[data-print-focus]")).find(
					(el) => el.dataset.printFocus === focusKey,
				) || detail.querySelector("h4")
			)?.focus();
	}
	search.oninput = () => {
		selected = "";
		render();
	};
	const refresh = async () => {
		const token = ++revision,
			events = await deskRegister(schedulerKey);
		if (!panel.isConnected || token !== revision) return;
		register = events;
		outputs = [...scheduledState(events).jobs.values()]
			.filter((j) => j.origin === "SM36")
			.reverse()
			.flatMap((job) => job.outputs.map((spool) => ({ job, spool })));
		render();
	};
	target.refreshScheduledJobs = refresh;
	await refresh();
	if (panel.isConnected) (detail.querySelector("h4") || search).focus();
}
