// A QAS fixture. Each log belongs to one run and each message names its step.
function basisJobRuns({ which, job, batch, app, pid, time, doc }) {
	const day = "2026-07-31";
	function closeRun(
		count,
		minute,
		reference,
		request,
		status,
		updateFailed = false,
	) {
		const steps = [
			{ number: "01", program: "ZFI_UPDATE", variant: "L001_CLOSE" },
			{ number: "02", program: "ZFI_RENDER", variant: "L001_PRINT" },
		];
		const log = [
			[
				minute + ":02",
				"I",
				"01",
				reference + "　更新要求 " + request + " を受領",
			],
		];
		if (updateFailed)
			log.push([
				minute + ":14",
				"A",
				"01",
				request + "　更新を中断。対象 " + reference,
			]);
		else {
			log.push(
				[
					minute + ":14",
					"S",
					"01",
					request + "　更新の確定を確認。対象 " + reference,
				],
				[minute + ":17", "I", "02", reference + "　締め一覧の出力開始"],
				[
					minute + ":22",
					status === "Canceled" ? "A" : "S",
					"02",
					status === "Canceled"
						? reference + "　印刷キューへの接続が中断"
						: reference + "　締め一覧の出力終了",
				],
			);
		}
		return {
			name: job,
			count,
			day,
			user: batch,
			server: app,
			status,
			reference,
			steps,
			log,
		};
	}
	return [
		closeRun(
			which ? "00231901" : "00230701",
			time,
			doc,
			pid,
			"Canceled",
			Boolean(which),
		),
		{
			name: "MM_PRINT",
			count: "00224101",
			day,
			user: "MM_BATCH",
			server: "APP02",
			status: "Finished",
			reference: "GR-63",
			steps: [{ number: "01", program: "ZMM_PRINT", variant: "L001_GR" }],
			log: [
				["22:41:00", "I", "01", "GR-63　入庫一覧の出力開始"],
				["22:41:16", "S", "01", "GR-63　入庫一覧の出力終了"],
			],
		},
		closeRun("00221001", "22:10", "DOC-62", "U310", "Finished"),
	];
}
function jobOverviewRow(run) {
	return [
		run.name,
		run.count,
		run.day,
		run.time || run.log[0][0],
		run.status,
		run.user,
		run.server,
	];
}
function showJobMonitor(target, runs, initial = "", openSpool) {
	const section = element("section", "");
	section.className = "job-monitor";
	const guide = element(
		"p",
		"QAS · 日本標準時。実行番号を開くとステップ、ジョブログ、保存された帳票を照会できます。既設の障害事例は工場 L001 の履歴です。",
	);
	linkTerms(guide);
	section.append(element("h3", "ジョブ実行一覧"), guide);
	const controls = element("div", "");
	controls.className = "job-filters";
	const filter = element("input", "");
	filter.type = "search";
	filter.value = initial;
	const status = element("select", "");
	for (const name of ["すべて", "Planned", "Released", "Canceled", "Finished"])
		status.add(new Option(name, name === "すべて" ? "" : name));
	for (const [label, field] of [
		["ジョブ名・実行番号・利用者など", filter],
		["実行状態", status],
	]) {
		const wrap = element("label", label);
		wrap.append(field);
		controls.append(wrap);
	}
	const list = element("div", "");
	section.append(controls, list);
	target.replaceChildren(section);
	function refresh() {
		list.replaceChildren();
		const words = canon(filter.value).split(" ").filter(Boolean);
		for (const run of runs) {
			const row = jobOverviewRow(run).join(" ").toUpperCase();
			if (
				(status.value && status.value !== run.status) ||
				!words.every((word) => row.includes(word))
			)
				continue;
			const detail = element("details", "");
			detail.dataset.jobCount = run.count;
			const summary = element("summary", "");
			const title = element("strong", run.name);
			const badge = element("span", run.status);
			badge.className =
				run.status === "Canceled"
					? "job-canceled"
					: run.status === "Finished"
						? "job-finished"
						: "job-pending";
			summary.append(
				title,
				document.createTextNode("　" + run.count + "　"),
				badge,
				element(
					"small",
					run.day +
						"　" +
						(run.time || run.log[0][0]) +
						"　" +
						run.user +
						" ／ " +
						run.server,
				),
			);
			detail.append(
				summary,
				element("h4", "ステップ定義　プログラム ／ バリアント"),
			);
			const steps = element("ol", "");
			for (const step of run.steps)
				steps.append(
					element(
						"li",
						step.number + "　" + step.program + "　／　" + step.variant,
					),
				);
			detail.append(steps, element("h4", "ジョブログ"));
			const log = element("ol", "");
			for (const [time, type, number, message] of run.log) {
				const item = element("li", "");
				item.append(
					element("b", time + "　" + type + "　Step " + number),
					element("span", message),
				);
				log.append(item);
			}
			detail.append(log);
			if (run.job) {
				detail.append(
					element(
						"p",
						"定義 " +
							run.job.at +
							" ／ 開始予定 " +
							(run.job.due || "未設定") +
							" ／ 実行 " +
							(run.job.executed || "未実行") +
							" JST",
					),
				);
				for (const output of run.outputs) {
					if (openSpool)
						addButton(detail, "SP01 で帳票 " + output.id + " を開く", () =>
							openSpool(output.id),
						);
					appendJobOutput(detail, output);
				}
			}
			list.append(detail);
		}
		if (!list.children.length)
			list.append(element("p", "条件に該当する実行はありません。"));
	}
	filter.oninput = status.onchange = refresh;
	refresh();
	return (updated) => {
		const open = new Set(
			Array.from(
				list.querySelectorAll("details[open]"),
				(el) => el.dataset.jobCount,
			),
		);
		runs = updated;
		refresh();
		for (const el of list.querySelectorAll("details"))
			el.open = open.has(el.dataset.jobCount);
	};
}
