// Two observations of the same isolated QAS system, in UTC. A work process
// number is local to an instance. A later sample may show a different request.
const instanceCodes = ["SM51", "SM50", "SM66"];
const qasInstances = ["qas-a_QAS_00", "qas-b_QAS_01"];
const processTimes = ["08:40:00", "08:42:00"];
function processSnapshot(time) {
	const later = time === processTimes[1];
	return [
		[qasInstances[0], "0", "DIA", "Waiting", "", "", ""],
		[qasInstances[0], "1", "BTC", "Running", "BATCH_A", "ZFI_DAILY_LIST", "18"],
		[qasInstances[0], "2", "UPD", "Waiting", "", "", ""],
		[qasInstances[1], "0", "DIA", "Waiting", "", "", ""],
		[
			qasInstances[1],
			"1",
			"BTC",
			later ? "Waiting" : "Running",
			later ? "" : "BATCH_FI",
			later ? "" : "ZFI_MONTH_END",
			later ? "" : "87",
		],
		[qasInstances[1], "2", "BTC", "Running", "BATCH_MM", "ZMM_STOCK", "12"],
	];
}
function processDesk(root, startingCode, initialInstance, initialTime) {
	let code = startingCode,
		instance = initialInstance || qasInstances[0],
		time = initialTime || processTimes[0],
		kind = "";
	const box = element("section", "");
	box.className = "process-desk";
	root.replaceChildren(box);
	function paint(focus = false) {
		box.replaceChildren();
		const title = element(
			"h3",
			code +
				"　" +
				{
					SM51: "アプリケーションサーバ一覧",
					SM50: "インスタンスのワークプロセス",
					SM66: "システム全体のワークプロセス",
				}[code],
		);
		title.tabIndex = -1;
		box.append(title);
		const filters = element("div", "");
		filters.className = "guide-filters";
		box.append(filters);
		function pick(name, options, value, fn) {
			const sel = element("select", "");
			sel.setAttribute("aria-label", name);
			for (const [id, label] of options) sel.add(new Option(label, id));
			sel.value = value;
			sel.onchange = () => {
				fn(sel.value);
				paint();
				box.querySelector('[aria-label="' + name + '"]')?.focus();
			};
			filters.append(glossaryField(name, sel));
			return sel;
		}
		pick(
			"観測時刻（UTC）",
			processTimes.map((t) => [t, t]),
			time,
			(v) => (time = v),
		);
		let rows = processSnapshot(time);
		if (code === "SM51") {
			for (const name of qasInstances) {
				const line = element("div", "");
				line.className = "instance-row";
				const types = [
					...new Set(rows.filter((r) => r[0] === name).map((r) => r[2])),
				];
				line.append(
					element("strong", name),
					element("span", "Active　" + types.join(" · ")),
				);
				addButton(line, name + " を SM50 で照会", () => {
					code = "SM50";
					instance = name;
					paint(true);
				});
				box.append(line);
			}
		} else {
			if (code === "SM50") {
				pick(
					"インスタンス",
					qasInstances.map((i) => [i, i]),
					instance,
					(v) => (instance = v),
				);
				rows = rows.filter((r) => r[0] === instance);
			}
			pick(
				"種別",
				[
					["", "すべて"],
					["BTC", "BTC　バックグラウンド"],
					["DIA", "DIA　対話"],
					["UPD", "UPD　更新"],
				],
				kind,
				(v) => (kind = v),
			);
			if (kind) rows = rows.filter((r) => r[2] === kind);
			box.append(
				element(
					"p",
					"2026-07-31 " + time + " UTC　" + rows.length + " プロセス",
				),
			);
			for (const [server, no, type, status, user, program, duration] of rows) {
				const detail = element("details", "");
				detail.className = "process-row";
				detail.append(
					element("summary", [server, "No. " + no, type, status].join("　")),
					element(
						"p",
						program
							? [user, program, "実行時間 " + duration + " 秒"].join("　")
							: "次の要求を待機中",
					),
				);
				box.append(detail);
			}
		}
		if (code !== "SM66")
			addButton(box, "SM66 で全体を照会", () => {
				code = "SM66";
				paint(true);
			});
		if (code !== "SM51")
			addButton(box, "SM51 でインスタンス一覧へ", () => {
				code = "SM51";
				paint(true);
			});
		if (focus) title.focus();
	}
	paint();
}
function processGuideSteps() {
	const rows = processSnapshot(processTimes[0]),
		target = rows.find((r) => r[5] === "ZFI_MONTH_END");
	return [
		{
			...exact(
				"二台の稼働インスタンスを確かめる",
				"QASで月末処理の所在を聞かれた。SM51の一覧から、バックグラウンド処理 BTC を提供する稼働中のインスタンス数を数えよ。",
				"台数",
				"2",
				"Active の二行でそれぞれ BTC の表示を見る。",
			),
			processView: "SM51",
		},
		{
			...exact(
				"月末処理を実行するプロセスを探す",
				"08:40 UTC の ZFI_MONTH_END を探す。SM66 で種別を BTC にし、各行を開いてインスタンス名、プロセス番号、利用者を控えよ。",
				"インスタンス 番号 利用者",
				[target[0], target[1], target[4]].join(" "),
				"プロセス番号はインスタンス内で付番される。二台とも No. 1 を持つため、プログラム名まで照合する。",
			),
			processView: "SM66",
		},
		{
			...exact(
				"二分後のプロセスを引き継ぐ",
				"同じインスタンスの No. 1 を SM50 で開き、観測時刻を08:42 UTC に変えよ。現在の状態と、ジョブ自体の成否を調べる次の取引コードを答えよ。",
				"状態 T-code",
				"Waiting SM37",
				"Waiting は次の要求を待つ状態。先ほどのジョブの終了状況は SM37 の実行履歴とジョブログで確認する。",
			),
			processView: "SM50",
			instance: target[0],
		},
	];
}

// Read-only execution history from a fictional month-end reporting job.
const applicationRuns = [
	{
		id: "AJ-0741",
		company: "L001",
		time: "07:30",
		status: "Finished",
		keyDate: "2026-07-30",
		message: "試算表を出力しました。",
		balance: "100,000",
	},
	{
		id: "AJ-0742",
		company: "L001",
		time: "08:00",
		status: "Canceled",
		keyDate: "2026-07-31",
		message: "出力先を開けなかったため、帳票の作成を中断しました。",
		balance: null,
	},
	{
		id: "AJ-0743",
		company: "H001",
		time: "08:15",
		status: "Finished",
		keyDate: "2026-07-31",
		message: "試算表を出力しました。",
		balance: "250,000",
	},
	{
		id: "AJ-0744",
		company: "L001",
		time: "08:40",
		status: "Finished",
		keyDate: "2026-07-31",
		message: "試算表を出力しました。",
		balance: "99,400",
	},
];
function applicationJobsDesk(root) {
	const panel = element("section", "");
	root.replaceChildren(panel);
	panel.append(
		element("h3", "F1240　Application Jobs"),
		element(
			"p",
			"既設の集計例四件は 2026-07-31 UTC。自分で計画したジョブの日時は JST で表示します。",
		),
	);
	const select = element("select", "");
	select.setAttribute("aria-label", "実行状態");
	let scheduled = [];
	for (const status of ["すべて", "Scheduled", "Finished", "Canceled"])
		select.add(new Option(status, status));
	const rows = element("div", "");
	panel.append(glossaryField("実行状態", select), rows);
	function show() {
		rows.replaceChildren();
		for (const job of scheduled.filter(
			(j) =>
				select.value === "すべて" ||
				(j.status === "Released" ? "Scheduled" : j.status) === select.value,
		)) {
			const section = element("section", "");
			section.className = "application-run";
			section.append(
				element(
					"h4",
					job.name +
						"　" +
						job.count +
						"　" +
						(job.status === "Released" ? "Scheduled" : job.status),
				),
				element(
					"p",
					job.company +
						"　基準日 " +
						job.keyDay +
						" ／ 開始予定 " +
						(job.due || "未設定") +
						" ／ 実行 " +
						(job.executed || "未実行") +
						" JST",
				),
			);
			const out = element("div", "");
			out.setAttribute("role", "status");
			if (job.executed)
				addButton(section, "ログを読む", () => {
					out.replaceChildren(
						...job.log.map((entry) => element("p", entry.join("　"))),
					);
				});
			if (job.outputs.length)
				addButton(section, "結果を読む", () => {
					out.replaceChildren();
					for (const item of job.outputs) appendJobOutput(out, item);
				});
			section.append(out);
			rows.append(section);
		}
		for (const run of applicationRuns.filter(
			(r) => select.value === "すべて" || r.status === select.value,
		)) {
			const section = element("section", "");
			section.className = "application-run";
			section.append(
				element("h4", [run.id, run.company, run.time, run.status].join("　")),
				element("p", "基準日　" + run.keyDate),
			);
			const out = element("p", "");
			out.setAttribute("role", "status");
			addButton(section, "ログを読む", () => {
				out.textContent = run.time + " UTC　" + run.message;
			});
			if (run.balance !== null)
				addButton(section, "結果を読む", () => {
					out.textContent =
						"勘定 1000　預金　" + run.balance + " JPY（借方残高）";
				});
			else section.append(element("small", "　結果なし"));
			section.append(out);
			rows.append(section);
		}
	}
	select.onchange = show;
	show();
	return (jobs) => {
		scheduled = jobs;
		show();
	};
}
function applicationJobSteps() {
	return [
		exact(
			"中断した実行を探す",
			"工場 L001 から「今朝の集計結果が届かない」と連絡が来た。実行状態で Canceled を選び、ログを読んで実行番号を報告しよう。",
			"実行番号",
			"AJ-0742",
			"Canceled は実行中断を表す。ログを読むと出力先を開けなかったと分かる。",
		),
		exact(
			"再実行の帳票を引き渡す",
			"同じ会社・同じ基準日で後から完了した回を開く。結果の預金残高を読み、実行番号と円額を入力しよう。",
			"実行番号 金額（数字）",
			"AJ-0744 99400",
			"Finished に絞り、会社 L001・基準日 2026-07-31・08:40 の行で「結果を読む」を選ぶ。",
		),
	].map((task) => ({ ...task, applicationJobs: true }));
}
