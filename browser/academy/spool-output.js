// Print data stays in the job snapshot. Delivery events only describe later output attempts.
const spoolDevices = {
	WH01: { label: "倉庫・ホスト受付まで", feedback: false },
	FI01: { label: "経理・装置の応答あり", feedback: true },
};
function printRequests(events, spool) {
	const requests = new Map();
	for (const e of events) {
		if (e.spool !== spool) continue;
		if (e.kind === "spool-send") {
			requests.set(e.ref, {
				...e,
				status: "Waiting",
				history: [e],
				receipts: [],
				received: 0,
			});
		} else if (e.kind === "spool-status") {
			const r = requests.get(e.ref);
			r.status = e.status;
			r.history.push(e);
		} else if (e.kind === "spool-receive") {
			const r = requests.get(e.ref);
			r.receipts.push(e);
			r.received += e.copies;
			r.history.push(e);
		}
	}
	return requests;
}
function spoolEvent(events, spool, raw) {
	const { jobs, clock } = scheduledState(events);
	const job = jobs.get(spool.slice(0, -2));
	must(
		job?.origin === "SM36" && job.outputs.some((o) => o.id === spool),
		"表示用に保存されたスプール依頼を選んでください。",
	);
	const requests = printRequests(events, spool);
	const [op, ...args] = tokens(canon(raw));
	const reference = (s) => /^[A-Z0-9][A-Z0-9_-]{0,31}$/.test(s || "");
	const quantity = (s) => /^[1-9][0-9]?$/.test(s || "");
	if (op === "SEND") {
		const [device, n, ref] = args;
		must(
			args.length === 3 &&
				Object.hasOwn(spoolDevices, device) &&
				quantity(n) &&
				reference(ref),
			"装置・部数（1〜99）・依頼参照（英数字等）を入力してください。",
		);
		const old = requests.get(ref);
		if (old) {
			must(
				old.device === device && old.copies === Number(n),
				"この依頼参照には別の装置または部数が登録されています。",
			);
			return null;
		}
		return {
			kind: "spool-send",
			spool,
			ref,
			number: requests.size + 1,
			at: clock,
			device,
			copies: Number(n),
		};
	}
	const [ref, arg, n] = args,
		r = requests.get(ref);
	must(r, "この帳票の出力依頼を選んでください。");
	if (op === "RECEIVE") {
		must(
			args.length === 3 && reference(arg) && quantity(n),
			"受領票の参照と、今回受け取った部数を指定してください。",
		);
		for (const request of requests.values()) {
			const old = request.receipts.find((e) => e.receipt === arg);
			if (old) {
				must(
					request.ref === ref && old.copies === Number(n),
					"この受領票には別の受領内容が登録されています。",
				);
				return null;
			}
		}
		must(
			r.status !== "Waiting" && r.received + Number(n) <= r.copies,
			"送信済みの依頼について、依頼部数の範囲内で新たに受領した部数を記録してください。",
		);
		return {
			kind: "spool-receive",
			spool,
			ref,
			receipt: arg,
			copies: Number(n),
			at: clock,
		};
	}
	must(
		["SIGNAL", "FAULT"].includes(op) &&
			args.length === 2 &&
			arg === r.status.toUpperCase(),
		"状態が変わりました。最新の出力依頼と装置の応答を確認してください。",
	);
	let status, evidence;
	if (op === "FAULT") {
		must(
			r.status === "Printing",
			"送信中の装置から異常応答が返った場合に記録できます。",
		);
		status = "Error";
		evidence = "装置が紙詰まりを報告。完了した部数は未確認。";
	} else if (r.status === "Waiting") {
		const feedback = spoolDevices[r.device].feedback;
		status = feedback ? "Printing" : "Complete";
		evidence = feedback
			? "ホストが受け付けた。装置からの最終応答を待機中。"
			: "ホストが受け付けた。この接続では装置の最終応答を取得しない。";
	} else {
		must(
			r.status === "Printing",
			"この出力依頼について次に受信する装置応答はありません。",
		);
		status = "Complete";
		evidence = "装置から処理完了の応答を受信。";
	}
	return { kind: "spool-status", spool, ref, status, evidence, at: clock };
}
function spoolDeliveryPanel(root, spool, requests, draft, execute) {
	const heading = element("h4", "出力依頼と受領票");
	heading.tabIndex = -1;
	heading.dataset.printFocus = "heading";
	root.append(heading);
	const primer = element("details", "");
	primer.open = draft.intro || false;
	primer.ontoggle = () => {
		draft.intro = primer.open;
	};
	primer.append(
		element("summary", "そもそも、帳票があるのに紙が届かないのはなぜ？"),
		element(
			"p",
			"この帳票を作った時点の数字をまとめた控えが残ります。これがスプール依頼です。どのプリンターで何部出すかを指示するたびに、同じ控えから出力依頼が一件できます。",
		),
		element(
			"p",
			"ここでは二台の仮想装置を使います。ホストは印刷データを預かるコンピューターです。倉庫の装置はホストが受け取ったところまで、経理の装置は印刷処理が終わったところまで返事をします。紙を受け取った人の連絡は受領票に記録します。",
		),
	);
	for (const p of primer.querySelectorAll("p")) linkTerms(p);
	root.append(primer);
	const message = element("p", "");
	message.setAttribute("role", "status");
	async function act(raw) {
		try {
			await execute(raw);
		} catch (e) {
			message.textContent = e.message || String(e);
		}
	}
	function input(key, initial) {
		const field = element("input", "");
		field.value = draft[key] ?? initial;
		field.autocomplete = "off";
		field.dataset.printFocus = key;
		field.oninput = () => {
			draft[key] = field.value;
		};
		return field;
	}
	const form = element("form", "");
	form.className = "guide-entry";
	const device = element("select", "");
	for (const [id, d] of Object.entries(spoolDevices))
		device.add(new Option(id + "　" + d.label, id));
	device.value = draft.device || "WH01";
	device.dataset.printFocus = "device";
	device.onchange = () => {
		draft.device = device.value;
	};
	const n = input("copies", "1"),
		ref = input("reference", "");
	n.inputMode = "numeric";
	const send = element("button", "この帳票の出力を依頼");
	send.type = "submit";
	send.dataset.printFocus = "send";
	form.append(
		glossaryField("出力装置", device),
		glossaryField("依頼部数", n),
		glossaryField("依頼参照", ref),
		send,
	);
	form.onsubmit = (e) => {
		e.preventDefault();
		act(["SEND", device.value, n.value, ref.value].join(" "));
	};
	root.append(form, message);
	if (!requests.size)
		root.append(element("p", "出力依頼は0件です。帳票は保存されています。"));
	for (const r of requests.values()) {
		const card = element("section", "");
		card.className = "print-request";
		card.dataset.printRef = r.ref;
		card.append(
			element("h5", "出力依頼 " + r.number + "　" + r.ref + "　" + r.device),
			element("strong", r.status),
			element(
				"p",
				"依頼 " + r.copies + " 部 ／ 受領票で確認 " + r.received + " 部",
			),
		);
		const log = element("ol", "");
		for (const e of r.history) {
			const line =
				e.kind === "spool-send"
					? "出力を依頼　" + e.copies + " 部"
					: e.kind === "spool-status"
						? e.status + "　" + e.evidence
						: "受領票 " + e.receipt + "　" + e.copies + " 部を受領";
			log.append(element("li", e.at.replace("T", " ") + " JST　" + line));
		}
		card.append(log);
		if (r.status === "Waiting" || r.status === "Printing") {
			const next = addButton(
				card,
				r.status === "Waiting"
					? "仮想ホストに引き渡す"
					: "仮想装置から完了応答を返す",
				() => act("SIGNAL " + r.ref + " " + r.status),
			);
			next.dataset.printFocus = "signal-" + r.ref;
			if (r.status === "Printing")
				addButton(card, "仮想装置から紙詰まりを報告", () =>
					act("FAULT " + r.ref + " " + r.status),
				).dataset.printFocus = "fault-" + r.ref;
		}
		if (r.status !== "Waiting" && r.received < r.copies) {
			const f = element("form", "");
			f.className = "guide-entry";
			const id = input("receipt-" + r.ref, ""),
				copies = input("received-" + r.ref, "1");
			copies.inputMode = "numeric";
			const b = element("button", "現場の受領票を記録");
			b.type = "submit";
			b.dataset.printFocus = "receive-" + r.ref;
			f.append(
				glossaryField("受領票番号", id),
				glossaryField("今回受け取った部数", copies),
				b,
			);
			f.onsubmit = (e) => {
				e.preventDefault();
				act(["RECEIVE", r.ref, id.value, copies.value].join(" "));
			};
			card.append(f);
		}
		root.append(card);
	}
}

const printShift = [
	[
		"倉庫からの照会を受ける",
		"「今朝の試算表が棚にありません」。まず SP01 の保存帳票を開き、その番号、勘定1000の借方残高、出力依頼の件数を控えます。",
		"INSPECT 8000000101 99400 0",
		"INSPECT の後に帳票番号、円額、件数を入力します。倉庫はまだ紙を受け取ったとは言っていません。",
	],
	[
		"倉庫行きの二部を依頼する",
		"倉庫の依頼票 SHIP01 に「WH01 宛てに2部」とあります。出力装置、部数、依頼参照を入れて送信してください。",
		"SEND WH01 2 SHIP01",
		"同じ帳票を出すので、集計ジョブを再実行する必要はありません。",
	],
	[
		"倉庫側の受付を見る",
		"WH01 の仮想ホストに印刷データを引き渡し、履歴にどの応答が返るか読んでください。",
		"SIGNAL SHIP01 WAITING",
		"倉庫のホストは印刷データを受け付けます。この接続ではその先の装置応答は届きません。",
	],
	[
		"電話でどこまで答えられるか",
		"倉庫から「紙は何部出ましたか」と聞かれました。装置の履歴だけで判断できる実際の印刷部数を答えてください。確定できなければ UNKNOWN と入力します。",
		"UNKNOWN",
		"Complete の直前の履歴を開き、だれが何を受け付けたのかを確かめましょう。依頼部数は2部です。",
	],
	[
		"現場から届いた受領票を記録する",
		"倉庫から「まず一部を受け取りました」と受領票 WH-17 が届きました。SHIP01 の今回の受領を記録してください。",
		"RECEIVE SHIP01 WH-17 1",
		"受領票で確認できた部数を記録します。残る一部については現場に照会できます。",
	],
	[
		"経理用の控えを別の装置に送る",
		"経理からも「同じ試算表を一部」と連絡がありました。依頼票は FILE01、装置は FI01 です。",
		"SEND FI01 1 FILE01",
		"一枚の保存帳票に複数の出力依頼を作れます。元の試算表を開いたまま別の装置を選んでください。",
	],
	[
		"経理側のホストへ引き渡す",
		"FILE01 のデータを仮想ホストへ渡します。経理の装置は完了応答を返せるので、受付直後の状態を確認してください。",
		"SIGNAL FILE01 WAITING",
		"Printing は最終応答を待っている状態です。",
	],
	[
		"装置の最終応答を受け取る",
		"経理の仮想装置から完了応答を返し、二台の Complete の根拠を読み比べてください。",
		"SIGNAL FILE01 PRINTING",
		"経理の装置は出力処理の完了を報告します。経理担当が紙を受け取ると、別途その受領票を登録できます。",
	],
	[
		"帳票と配送の根拠を引き継ぐ",
		"次の当番に、出力依頼の件数、依頼した合計部数、受領票で確認した合計部数、元の試算表の預金残高を引き継いでください。",
		"HANDOVER 2 3 1 99400",
		"HANDOVER の後に四つの数を入力します。出力依頼の追加で仕訳は増えません。",
	],
];
function printShiftBook(ledger, inputs) {
	const events = [advanceJobTime([], "2026-08-01T08:15", () => ledger)];
	const job = defineScheduledJob(events, {
		origin: "SM36",
		name: "FI_MORNING",
		token: "print-shift",
		company: "L001",
		keyDay: "2026-07-31",
		steps: ["ZFI_TRIAL"],
	});
	events.push(job);
	events.push(releaseScheduledJob(events, job.count, null, true, () => ledger));
	const spool = scheduledState(events).jobs.get(job.count).outputs[0];
	for (const [i, cmd] of inputs.entries()) {
		must(cmd === printShift[i]?.[2], "保存した出力履歴を確認してください。");
		if (/^(SEND|SIGNAL|RECEIVE) /.test(cmd))
			events.push(spoolEvent(events, spool.id, cmd));
	}
	return { spool, events, requests: printRequests(events, spool.id) };
}
function printShiftDesk(ledger, inputs) {
	const { spool, requests } = printShiftBook(ledger, inputs);
	const root = $("screen");
	root.replaceChildren(element("h3", "SP01　スプール依頼 " + spool.id));
	const source = element("details", "");
	source.className = "print-source";
	source.append(element("summary", "保存した試算表を開く"));
	appendJobOutput(source, spool);
	const table = source.querySelector(".grid-scroll");
	table.tabIndex = 0;
	table.setAttribute("role", "region");
	table.setAttribute("aria-label", "帳票 " + spool.id + " の勘定別残高");
	root.append(source);
	spoolDeliveryPanel(root, spool.id, requests, {}, (cmd) => submit(cmd));
}
function printShiftSteps() {
	return printShift.map(([title, brief, example, notes], i) => ({
		...step(
			title,
			brief,
			"操作または照会結果",
			notes,
			(raw, env) => {
				const cmd = canon(raw);
				const { spool, events, requests } = printShiftBook(
					env.db,
					env.jobInputs,
				);
				const cash = gridRows(spool.grid).find(
					(r) => r.code === "1000",
				).debit_balance;
				let expected = example;
				if (i === 0)
					expected = ["INSPECT", spool.id, cash, requests.size].join(" ");
				if (i === 3) {
					const r = requests.get("SHIP01");
					must(
						r?.status === "Complete" &&
							!spoolDevices[r.device].feedback &&
							!r.received,
						"倉庫側のホスト受付履歴を確認してください。",
					);
				}
				if (i === printShift.length - 1) {
					const rows = [...requests.values()];
					expected = [
						"HANDOVER",
						requests.size,
						rows.reduce((n, r) => n + r.copies, 0),
						rows.reduce((n, r) => n + r.received, 0),
						cash,
					].join(" ");
				}
				must(cmd === expected, notes);
				const event = /^(SEND|SIGNAL|RECEIVE) /.test(cmd)
					? spoolEvent(events, spool.id, cmd)
					: null;
				const after = printRequests(
					event ? [...events, event] : events,
					spool.id,
				);
				return {
					jobInput: cmd,
					message:
						i === 3
							? "倉庫のホストが受け付けました。実際に紙が何部出たかは現時点では不明です。"
							: i === 0
								? "表示用の試算表は保存済みです。どの装置にも出力を依頼していません。"
								: i === printShift.length - 1
									? "倉庫からの受領票は一部。経理には装置の完了応答がありました。預金残高は元の帳票で確認できました。"
									: "出力履歴を記録しました。",
					grid: {
						columns: [
							"依頼参照",
							"出力装置",
							"状態",
							"依頼部数",
							"確認した受領部数",
						],
						rows: [...after.values()].map((r) => [
							r.ref,
							r.device,
							r.status,
							String(r.copies),
							String(r.received),
						]),
					},
				};
			},
			example,
		),
		printShift: true,
	}));
}
