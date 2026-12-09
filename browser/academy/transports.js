// A Workbench request carries a frozen set of repository objects from DEV to QAS.
const transportKey = "basis/transports/DEV-QAS";
const transportObjects = {
	ZFI_SOURCE_REF: { type: "DTEL", name: "証憑参照のデータ項目" },
	ZFI_SOURCE_LIST: { type: "PROG", name: "証憑別の仕訳明細帳票" },
};
function transportState(events) {
	const requests = new Map(),
		installed = new Map(),
		queue = [];
	let next = 910000;
	for (const event of events) {
		const req = requests.get(event.request);
		switch (event.kind) {
			case "create":
				requests.set(event.request, {
					...event,
					released: false,
					tasks: new Map([
						[event.task, { owner: event.owner, released: false, objects: [] }],
					]),
					attempts: [],
				});
				next += 2;
				break;
			case "task":
				req.tasks.set(event.task, {
					owner: event.owner,
					released: false,
					objects: [],
				});
				next++;
				break;
			case "record":
				req.tasks.get(event.task).objects.push(event.object);
				break;
			case "releaseTask":
				req.tasks.get(event.task).released = true;
				break;
			case "export":
				req.released = true;
				req.objects = event.objects;
				queue.push(req.request);
				break;
			case "import":
				req.attempts.push(event);
				for (const line of event.lines)
					if (line.rc < 8) installed.set(line.object, req.request);
				break;
		}
	}
	return { requests, installed, queue, next };
}
function transportChange(events, action) {
	const s = transportState(events),
		{ kind, token } = action;
	if (events.some((e) => e.token === token)) return null;
	const number = (n) => {
		must(n <= 999999, "この DEV の移送番号を使い切りました。");
		return "DEVK" + n;
	};
	const owner = () => {
		const id = canon(action.owner);
		must(
			/^[A-Z][A-Z0-9_]{0,11}$/.test(id),
			"担当者名を英字で始まる12字以内の英数字・下線で入力してください。",
		);
		return id;
	};
	if (kind === "create") {
		const title = action.title.trim();
		must(
			title && title.length <= 60,
			"依頼の説明を1〜60字で入力してください。",
		);
		return {
			kind,
			token,
			request: number(s.next),
			task: number(s.next + 1),
			title,
			owner: owner(),
		};
	}
	const req = s.requests.get(action.request);
	must(req, "対象の移送依頼を選んでください。");
	const base = { kind, token, request: req.request, at: action.at };
	if (kind === "import") {
		must(
			req.released,
			"DEV で親の依頼をリリースすると QAS のキューに入ります。",
		);
		// Two operators confirming the same displayed attempt produce one import.
		if (req.attempts.length !== action.previous) return null;
		const deployed = new Set(s.installed.keys());
		const lines = req.objects.map((object) => {
			if (object === "ZFI_SOURCE_REF") {
				deployed.add(object);
				return { object, rc: 0, message: "データ項目を有効化しました。" };
			}
			if (!deployed.has("ZFI_SOURCE_REF"))
				return {
					object,
					rc: 8,
					message:
						"帳票が参照する ZFI_SOURCE_REF が QAS にありません。先行する項目定義の依頼を取り込んでから再実行してください。",
				};
			return {
				object,
				rc: 4,
				message:
					"帳票を有効化しました。追加言語 DE の見出しが未翻訳です。使用言語と帳票の結果を確認してください。",
			};
		});
		return {
			...base,
			attempt: req.attempts.length + 1,
			rc: Math.max(...lines.map((line) => line.rc)),
			lines,
		};
	}
	must(
		!req.released,
		"この依頼はリリース済みです。変更を届けるには新しい依頼を作成してください。",
	);
	if (kind === "task") return { ...base, task: number(s.next), owner: owner() };
	if (kind === "export") {
		must(
			[...req.tasks.values()].every((t) => t.released),
			"未リリースの子タスクがあります。担当者とタスク番号を確認してください。",
		);
		const recorded = new Set([...req.tasks.values()].flatMap((t) => t.objects));
		must(recorded.size, "この依頼には運ぶオブジェクトがありません。");
		return {
			...base,
			objects: Object.keys(transportObjects).filter((o) => recorded.has(o)),
		};
	}
	const task = req.tasks.get(action.task);
	must(task && !task.released, "変更可能な子タスクを選んでください。");
	if (kind === "releaseTask") return { ...base, task: action.task };
	must(
		kind === "record" && Object.hasOwn(transportObjects, action.object),
		"記録する教材オブジェクトを選んでください。",
	);
	for (const r of s.requests.values())
		if (!r.released)
			for (const [id, t] of r.tasks)
				must(
					!t.objects.includes(action.object),
					"この変更は " + r.request + " の " + id + " に記録済みです。",
				);
	return { ...base, task: action.task, object: action.object };
}
function transportReport(ledger, id) {
	return sql(
		ledger,
		"SELECT RBUKRS,LAB_ID,RACCT,HSL FROM ACDOCA WHERE LAB_ID='" +
			id.replaceAll("'", "''") +
			"' ORDER BY DOCLN",
	);
}
async function transportDesk(target, code, initial) {
	const tms = code === "STMS",
		panel = element("section", "");
	panel.className = "transport-desk";
	target.replaceChildren(panel);
	panel.append(
		element(
			"p",
			tms
				? "QAS は検証用のシステムです。DEV から届いた移送依頼を取り込み、ログと帳票の結果を確認します。"
				: "DEV は開発用のシステムです。変更した項目や帳票を移送依頼にまとめ、検証用の QAS に届けます。ここでは Workbench Request を扱います。",
		),
	);
	const coach = element("details", "");
	coach.append(
		element("summary", "そもそも移送って何？"),
		element(
			"p",
			"経理から「証憑番号で仕訳を探せる帳票がほしい」と頼まれました。開発者は DEV で作り、運用担当は QAS に届けて試します。変更したプログラムやデータ定義を別のシステムに運ぶ手続きを移送と呼びます。工場の仕訳は各社の帳簿に残ります。",
		),
		element(
			"p",
			"二人で作業します。先に AO の依頼に帳票 ZFI_SOURCE_LIST を、次に KEI の別の依頼に項目 ZFI_SOURCE_REF を記録し、それぞれ子タスク、親の依頼の順でリリースしてください。STMS で帳票だけを先に取り込み、ログを読んで復旧しましょう。最後は帳票で工場の出資伝票 CAPITAL を照会します。",
		),
	);
	const advice = element("p", "");
	coach.append(advice);
	panel.append(coach);
	for (const paragraph of coach.querySelectorAll("p")) linkTerms(paragraph);
	const status = element("p", "");
	status.setAttribute("role", "status");
	const select = (caption, parent) => {
		const input = element("select", "");
		input.setAttribute("aria-label", caption);
		parent.append(
			glossaryField(
				caption,
				input,
				{ 移送依頼: "transport-request", 子タスク: "transport-task" }[caption],
			),
		);
		return input;
	};
	const field = (parent, label, value, limit) => {
		const input = element("input", "");
		input.value = value;
		input.maxLength = limit;
		input.autocomplete = "off";
		parent.append(glossaryField(label, input));
		return input;
	};
	const section = (title) => {
		const el = element("section", "");
		el.className = "transport-section";
		el.append(element("h3", title));
		panel.append(el);
		return el;
	};
	let state = transportState([]),
		selected = initial || "",
		length = -1,
		working = false;
	const newRequest = tms ? null : section("依頼を作る");
	let title, owner;
	if (newRequest) {
		const form = element("form", "");
		form.className = "guide-entry";
		newRequest.append(form);
		title = field(form, "依頼の説明", "", 60);
		owner = field(form, "依頼と最初のタスクの担当者", "AO", 12);
		const create = element("button", "依頼を作成");
		create.type = "submit";
		form.append(create);
		form.onsubmit = (e) => {
			e.preventDefault();
			mutate({ kind: "create", title: title.value, owner: owner.value });
		};
	}
	const overview = section(
		tms ? "QAS の移送キューと受領済み依頼" : "依頼と子タスク",
	);
	const chooser = select("移送依頼", overview);
	const description = element("p", ""),
		info = element("div", "");
	overview.append(description, info);
	const controls = section(tms ? "QAS に取り込む" : "選んだ依頼を編集する");
	let task,
		object,
		user,
		confirmation,
		pendingImport,
		recordObject,
		releaseTask,
		releaseRequest;
	if (!tms) {
		task = select("子タスク", controls);
		object = select("変更したオブジェクト", controls);
		for (const [key, v] of Object.entries(transportObjects))
			object.add(new Option(v.type + "　" + key + "　" + v.name, key));
		recordObject = addButton(controls, "変更をタスクに記録", () =>
			mutate({ kind: "record", task: task.value, object: object.value }),
		);
		releaseTask = addButton(controls, "このタスクをリリース", () =>
			mutate({ kind: "releaseTask", task: task.value }),
		);
		const extra = element("details", "");
		extra.append(element("summary", "別の担当者のタスクを追加"));
		controls.append(extra);
		user = field(extra, "追加する担当者", "", 12);
		addButton(extra, "タスクを追加", () =>
			mutate({ kind: "task", owner: user.value }),
		);
		releaseRequest = addButton(controls, "親の依頼をリリース", () =>
			mutate({ kind: "export" }),
		);
	} else {
		const attempt = addButton(controls, "選んだ依頼を取り込む", () => {
			pendingImport = {
				request: selected,
				previous: state.requests.get(selected).attempts.length,
			};
			explanation.textContent =
				"対象 QAS　" +
				selected +
				" ／ 第" +
				(pendingImport.previous + 1) +
				"回。依頼番号と対象システムを確認してください。";
			confirmation.hidden = false;
			confirm.focus();
		});
		attempt.id = "transport-import";
		confirmation = element("div", "");
		confirmation.hidden = true;
		const explanation = element("p", "");
		confirmation.append(explanation);
		const confirm = addButton(confirmation, "QAS への取り込みを確定", () => {
			if (!pendingImport || pendingImport.request !== selected) return;
			const previous = pendingImport.previous;
			pendingImport = null;
			confirmation.hidden = true;
			attempt.focus();
			mutate({ kind: "import", previous });
		});
		addButton(confirmation, "戻る", () => {
			pendingImport = null;
			confirmation.hidden = true;
			attempt.focus();
		});
		controls.append(confirmation);
	}
	const trail = tms ? section("インポート履歴") : null;
	const detail = tms ? element("div", "") : null;
	if (trail) trail.append(detail);
	const check = tms ? section("QAS の帳票を試す") : null;
	let doc, checkOutput;
	if (check) {
		check.append(
			element(
				"p",
				"稼働中の ZFI_SOURCE_LIST で、選択中の会社の仕訳を原伝票から引きます。最初の出資伝票は CAPITAL です。",
			),
		);
		const form = element("form", "");
		form.className = "guide-entry";
		check.append(form);
		doc = field(form, "教材伝票ID", "CAPITAL", 64);
		const submit = element("button", "帳票を実行");
		submit.type = "submit";
		form.append(submit);
		checkOutput = element("div", "");
		checkOutput.className = "grid-scroll";
		check.append(checkOutput);
		form.onsubmit = (e) => {
			e.preventDefault();
			checkOutput.replaceChildren();
			try {
				must(
					state.installed.has("ZFI_SOURCE_LIST"),
					"QAS に有効な帳票がありません。依頼のインポート履歴を確認してください。",
				);
				const id = doc.value.trim();
				must(id, "伝票IDを入力してください。");
				const grid = transportReport(practiceLedger, id);
				must(
					grid.rows.length,
					"会社 " + companyCode + " の帳簿にその教材伝票はありません。",
				);
				const sum = grid.rows.reduce((n, line) => n + BigInt(line[3]), 0n);
				status.textContent =
					companyCode +
					"　" +
					id +
					"　" +
					grid.rows.length +
					" 明細　符号付き合計 " +
					sum +
					" 円";
				checkOutput.append(
					element(
						"p",
						"帳票を届けた依頼 " + state.installed.get("ZFI_SOURCE_LIST"),
					),
				);
				drawGrid(grid, checkOutput);
			} catch (e) {
				status.textContent = e.message || String(e);
			}
		};
	}
	const jump = addButton(
		panel,
		tms ? "DEV の移送依頼を開く" : "QAS の移送キューを開く",
		() =>
			runCompany(
				tms
					? "SE09" + (selected ? " " + selected : "")
					: "STMS QAS" +
							(state.requests.get(selected)?.released ? " " + selected : ""),
			),
	);
	panel.append(status);
	function render() {
		const choices = tms ? state.queue : [...state.requests.keys()].reverse();
		const req = choices.includes(selected)
			? state.requests.get(selected)
			: null;
		chooser.replaceChildren();
		for (const id of choices) {
			const r = state.requests.get(id),
				last = r.attempts.at(-1);
			const label = tms
				? last
					? "RC " + String(last.rc).padStart(4, "0")
					: "取込待ち"
				: r.released
					? "Released"
					: "Modifiable";
			chooser.add(new Option(id + "　" + label + "　" + r.title, id));
		}
		chooser.value = selected;
		const failed = state.queue
			.map((id) => state.requests.get(id))
			.find((r) => r.attempts.at(-1)?.rc === 8);
		if (state.installed.has("ZFI_SOURCE_LIST"))
			advice.textContent =
				"帳票が QAS に届きました。「QAS の帳票を試す」で CAPITAL を指定し、経理に預金勘定の行と金額を伝えましょう。";
		else if (failed)
			advice.textContent = state.installed.has("ZFI_SOURCE_REF")
				? "項目定義は有効です。先ほど失敗した " +
					failed.request +
					" を選び直して再取り込みし、2回分のログを比べましょう。"
				: "帳票の初回の取り込みでエラーが出ています。ログに書かれた項目名を含む依頼を探し、QAS に取り込みましょう。";
		else if (!req)
			advice.textContent = tms
				? "まだ届いていなければ、DEV で親の依頼がリリース済みかを確認しましょう。"
				: "依頼の説明に「証憑別の帳票」、担当者に AO を入れて依頼を一つ作りましょう。";
		else if (tms)
			advice.textContent =
				"対象が QAS であることを確かめ、選んだ依頼を取り込んで、オブジェクト別のログを読んでみましょう。";
		else if (req.released)
			advice.textContent =
				"親の依頼を送り出しました。QAS の移送キューを開いて受け取りましょう。";
		else if ([...req.tasks.values()].every((t) => t.released))
			advice.textContent =
				"全員の子タスクがリリース済みです。親の依頼をリリースして QAS に届けましょう。";
		else if ([...req.tasks.values()].some((t) => t.objects.length))
			advice.textContent =
				"担当者の変更が記録されています。子タスクをリリースし、ほかに変更可能なタスクが残っているか見てください。";
		else
			advice.textContent =
				"担当者の子タスクを選び、その人が変更したオブジェクトを記録してください。";
		description.textContent = req
			? req.request + "　" + req.title + "　担当 " + req.owner + " ／ DEV → QAS"
			: choices.length
				? "一覧から依頼を選んでください。"
				: tms
					? "QAS に届いた依頼はまだありません。DEV で親の依頼をリリースすると一覧に現れます。"
					: "依頼はまだありません。説明と担当者を入力して最初の依頼を作りましょう。";
		info.replaceChildren();
		controls.hidden = !req || (!tms && req.released);
		if (req && !tms) {
			const current = task.value;
			task.replaceChildren();
			for (const [id, t] of req.tasks) {
				info.append(
					element(
						"p",
						id +
							"　" +
							t.owner +
							"　" +
							(t.released ? "Released" : "Modifiable") +
							"　" +
							(t.objects.join("、") || "オブジェクト未登録"),
					),
				);
				if (!t.released) task.add(new Option(id + "　" + t.owner, id));
			}
			recordObject.disabled =
				releaseTask.disabled =
				object.disabled =
				task.disabled =
					task.options.length === 0;
			if ([...task.options].some((o) => o.value === current))
				task.value = current;
		}
		if (tms) {
			if (req) {
				const attempt = controls.querySelector("button");
				attempt.dataset.previous = req.attempts.length;
				attempt.textContent = req.attempts.length
					? "選んだ依頼を再取り込み"
					: "選んだ依頼を取り込む";
				info.append(element("p", "オブジェクト　" + req.objects.join("、")));
			}
			detail.replaceChildren();
			const attempts = req?.attempts || [];
			if (!attempts.length)
				detail.append(element("p", "この依頼の実行記録はまだありません。"));
			for (const a of [...attempts].reverse()) {
				const row = element("section", "");
				row.tabIndex = -1;
				row.className = "transport-log";
				row.append(
					element(
						"h4",
						req.request +
							" ／ 第" +
							a.attempt +
							"回　RC " +
							String(a.rc).padStart(4, "0"),
					),
					element("small", a.at + " UTC"),
				);
				for (const line of a.lines)
					row.append(
						element(
							"p",
							line.object +
								"　RC " +
								String(line.rc).padStart(4, "0") +
								"　" +
								line.message,
						),
					);
				detail.append(row);
			}
		}
	}
	function apply(events, preferred) {
		if (!panel.isConnected || events.length < length) return;
		length = events.length;
		state = transportState(events);
		const ids = tms ? state.queue : [...state.requests.keys()].reverse();
		if (preferred && ids.includes(preferred)) selected = preferred;
		else if (!ids.includes(selected) && (!initial || selected !== initial))
			selected = ids[0] || "";
		render();
	}
	chooser.onchange = () => {
		selected = chooser.value;
		if (confirmation) {
			pendingImport = null;
			confirmation.hidden = true;
		}
		render();
		remember();
	};
	function remember() {
		practiceState.transportSelection = selected;
		savePractice();
	}
	async function mutate(action) {
		if (working) return;
		working = true;
		const input = {
			...action,
			request: selected,
			token: handbookId(),
			at: new Date().toISOString().slice(0, 19).replace("T", " "),
		};
		try {
			let added;
			const events = await deskRegister(
				transportKey,
				(rows) => (added = transportChange(rows, input)),
			);
			if (added) notifyRegisterChange(transportKey, events.length);
			if (!panel.isConnected) return;
			apply(events, added?.request);
			remember();
			if (added?.kind === "create") title.value = "";
			if (added?.kind === "task") task.value = added.task;
			const message = {
				create: "依頼と最初のタスクを作成しました。",
				task: "タスクを追加しました。",
				record: "変更を記録しました。",
				releaseTask: "子タスクをリリースしました。",
				export: "親の依頼をリリースし、QAS のキューに追加しました。",
				import: "インポート履歴を確認してください。",
			};
			status.textContent = added
				? added.request + "　" + message[action.kind]
				: "この取り込みはすでに記録されています。";
			if (added?.kind === "create" || added?.kind === "task") task.focus();
			if (added?.kind === "releaseTask" && !task.options.length)
				releaseRequest.focus();
			if (added?.kind === "export") jump.focus();
			if (added?.kind === "import")
				detail.querySelector(".transport-log")?.focus();
			if (added && !(added.kind === "import" && added.rc >= 8))
				receiptEffect("recorded", $("company-receipt"));
		} catch (e) {
			if (panel.isConnected) status.textContent = e.message || String(e);
		} finally {
			working = false;
		}
	}
	target.refreshTransports = async () =>
		apply(await deskRegister(transportKey));
	await target.refreshTransports();
	if (panel.isConnected) {
		if (initial && chooser.value !== initial)
			status.textContent = initial + " はこの一覧にありません。";
		remember();
		if (tms && !selected) jump.focus();
		else if (selected) chooser.focus();
		else title?.focus();
	}
}

// Each accepted operation has one successor. Rebuilding its prefix makes a saved
// course step portable without sharing the normal company's transport register.
function transportOrganizerSteps() {
	const events = [];
	const append = (action) => {
		const event = transportChange(events, {
			...action,
			token: "lesson-" + events.length,
			at: "2026-07-31 09:00:00",
		});
		events.push(event);
		return event;
	};
	const project = append({
		kind: "create",
		title: "証憑別の仕訳明細",
		owner: "AO",
	});
	const request = project.request;
	const second = append({ kind: "task", request, owner: "KEI" });
	append({
		kind: "record",
		request,
		task: project.task,
		object: "ZFI_SOURCE_LIST",
	});
	append({
		kind: "record",
		request,
		task: second.task,
		object: "ZFI_SOURCE_REF",
	});
	append({ kind: "releaseTask", request, task: project.task });
	const read = transportState(events).requests.get(request);
	const tasksGrid = {
		columns: ["子タスク", "担当者", "状態", "オブジェクト"],
		rows: [...read.tasks].map(([id, t]) => [
			id,
			t.owner,
			t.released ? "Released" : "Modifiable",
			t.objects.join(" "),
		]),
	};
	const notes =
		"SE09 と SE10 で依頼・タスクを調べ、STMS で QAS の履歴を読みます。この当番の RELEASE と IMPORT は教材の入力形式です。通常業務では同じ操作を画面で行えます。";
	const open = (raw, msg) => {
		must(["SE09 " + request, "SE10 " + request].includes(canon(raw)), msg);
		return {
			message: "二人分の子タスクと状態を照合してください。",
			grid: tasksGrid,
		};
	};
	const decisions = [
		step(
			"開発担当の依頼を開く",
			"経理が証憑別の帳票を待っている。開発担当から依頼 " +
				request +
				" が届いた。移送オーガナイザを開いてタスクを調べる。",
			"SE09 依頼番号",
			notes,
			(raw) => open(raw, "依頼票の番号を照合してください。"),
			"SE09 " + request,
		),
	];
	function operation(title, brief, command, change, feedback) {
		const before = [...events];
		const event = append(change);
		decisions.push(
			step(
				title,
				brief,
				"教材の操作と対象番号",
				notes,
				(raw) => {
					must(
						canon(raw) === command,
						"操作対象と依頼番号・タスク番号を照合してください。",
					);
					const actual = transportChange(before, {
						...change,
						at: event.at,
						token: event.token,
					});
					return feedback(actual);
				},
				command,
			),
		);
	}
	operation(
		"残っている担当者のタスクをリリース",
		"親の依頼には二人が参加した。AO のタスクは Released である。前の画面から引き継いだ一覧で KEI の番号を確認し、残っている子タスクをリリースする。",
		"RELEASE TASK " + second.task,
		{ kind: "releaseTask", request, task: second.task },
		(e) => ({
			message: e.task + "　Released。全担当者の作業がまとまりました。",
		}),
	);
	operation(
		"親の依頼を QAS へ送り出す",
		"二人分のタスクがそろった。親の番号を指定し、依頼をエクスポートする。",
		"RELEASE REQUEST " + request,
		{ kind: "export", request },
		(e) => ({
			message: e.request + " が QAS の移送キューに入りました。",
			grid: {
				columns: ["固定されたオブジェクト"],
				rows: e.objects.map((o) => [o]),
			},
		}),
	);
	operation(
		"QAS に取り込んでログを開く",
		"同じ依頼に項目と帳票が入っている。検証機に取り込み、どちらのオブジェクトに警告が出たかを見る。",
		"IMPORT QAS " + request,
		{ kind: "import", request, previous: 0 },
		(e) => ({
			message: "QAS　RC " + String(e.rc).padStart(4, "0"),
			grid: {
				columns: ["オブジェクト", "RC", "説明"],
				rows: e.lines.map((l) => [
					l.object,
					String(l.rc).padStart(4, "0"),
					l.message,
				]),
			},
		}),
	);
	const imported = transportState(events).requests.get(request).attempts[0];
	const warned = imported.lines.find((l) => l.rc === 4);
	decisions.push(
		step(
			"経理への引継ぎ",
			"依頼 " +
				request +
				" の結果を引き継ぐ。警告が出たオブジェクト名と RC を確認する。",
			"オブジェクト名 RC（4桁）",
			"RC 0004 は警告を伴う完了です。この帳票ではドイツ語の見出しに警告があります。続いて日本語の帳票と明細を確かめます。",
			(raw) => {
				must(
					canon(raw) === warned.object + " 0004",
					"オブジェクト別ログを確認してください。",
				);
				return { message: "経理に引き継ぎました。 " + warned.message };
			},
			warned.object + " 0004",
		),
	);
	decisions.push(
		step(
			"既知の出資伝票で確かめる",
			"工場の出資伝票 CAPITAL に帳票を適用する。何行で、勘定1000の預金は何円か。",
			"明細数 預金額",
			"教材の初期出資は100,000円です。帳票の表では正が借方、負が貸方です。",
			(raw, env) => {
				const grid = transportReport(env.db, "CAPITAL");
				const cash = grid.rows.find((line) => line[2] === "1000");
				must(
					canon(raw) === grid.rows.length + " " + cash[3],
					"会社と伝票をそろえ、預金勘定の行を確認してください。",
				);
				return {
					message: "帳票の件数と預金額を工場の元の仕訳と照合しました。",
					grid,
				};
			},
			"2 100000",
		),
	);
	return decisions;
}
