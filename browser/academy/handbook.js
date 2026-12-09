// A portable handbook carries only the learner's progress. Rebuild the ledgers
// from the accepted events with the same seed after opening it on another device.
function portableHandbook() {
	const fileInput = $("handbook-file"),
		status = $("handbook-status"),
		apply = $("handbook-apply");
	const format = "erp-lab-handbook/1";
	let pending = null,
		revision = 0;
	const plain = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
	function valid(ok) {
		if (!ok)
			throw Error(
				"この版では手帳を読み込めません。元の端末と同じ版か、それ以降のゲームで開いてください。",
			);
	}
	function validate(state) {
		valid(
			plain(state) &&
				Number.isInteger(state.seed) &&
				state.seed >= 0 &&
				state.seed < 1000000 &&
				plain(state.records),
		);
		const known = new Map(tracks.map((t) => [t.id, t]));
		valid(!state.last || known.has(state.last));
		let passed = 0;
		for (const [id, r] of Object.entries(state.records)) {
			const t = known.get(id);
			if (id === "spool-delivery") {
				const actions = r?.jobInputs ?? [];
				valid(
					Array.isArray(actions) &&
						actions.length === r?.i &&
						actions.every((c, i) => c === printShift[i]?.[2]),
				);
			}
			if (id === "job-scheduling") {
				const actions = r?.jobInputs ?? [];
				valid(
					Array.isArray(actions) &&
						actions.length === Math.min(r?.i, 6) &&
						actions.every((c, i) => c === schedulingLesson[i][2]),
				);
			}
			valid(
				t &&
					plain(r) &&
					Number.isInteger(r.i) &&
					r.i >= 0 &&
					r.i <= t.steps.length &&
					Array.isArray(r.events) &&
					r.events.length <= 10000,
			);
			valid(
				r.events.every(
					(e) =>
						plain(e) &&
						(e.company === undefined ||
							(t.partner && ["HQ", "PLANT"].includes(e.company))) &&
						((typeof e.line === "string" &&
							e.line.length <= 8192 &&
							!/[\r\n]/.test(e.line)) ||
							(id === "bank" &&
								Object.hasOwn(book.xml, e.xml) &&
								(e.day === undefined || calendarDate(e.day)))),
				),
			);
			if (r.positionProfile !== undefined) {
				const p = r.positionProfile;
				valid(
					id === "cash-position" &&
						plain(p) &&
						p.id === "SHIFT" &&
						p.consider === true &&
						p.rev === 1 &&
						typeof p.name === "string" &&
						p.name.trim().length > 0 &&
						p.name.length <= 60,
				);
			}
			const review = r.review ?? [];
			valid(
				Array.isArray(review) &&
					new Set(review).size === review.length &&
					review.every(
						(i) => Number.isInteger(i) && i >= 0 && i < t.steps.length,
					),
			);
			if (r.last) {
				valid(plain(r.last) && typeof r.last.message === "string");
				const g = r.last.grid;
				if (g)
					valid(
						plain(g) &&
							Array.isArray(g.columns) &&
							g.columns.every((x) => typeof x === "string") &&
							Array.isArray(g.rows) &&
							g.rows.every(
								(row) => Array.isArray(row) && row.length === g.columns.length,
							),
					);
			}
			if (r.draft) {
				const d = r.draft;
				valid(
					id === "fb01" &&
						d.postingDate === day &&
						d.docDate === day &&
						d.reference === "BK-731" &&
						Array.isArray(d.lines) &&
						d.lines.every(
							(line) =>
								Array.isArray(line) &&
								line.length === 3 &&
								["40", "50"].includes(line[0]) &&
								["1000", "3000", "4000", "5100"].includes(line[1]) &&
								/^[1-9]\d{0,9}$/.test(String(line[2])),
						),
				);
			}
			if (r.backup)
				valid(
					id === "restore" &&
						typeof r.backup.data === "string" &&
						/^[a-f0-9]{64}$/.test(r.backup.hash),
				);
			valid(!r.restored || r.backup);
			passed += Math.max(0, r.i - review.length);
		}
		return passed;
	}
	const checksum = (text) => digest(new TextEncoder().encode(text));
	$("handbook-save").onclick = async () => {
		try {
			const data = await exclusiveBook(() =>
					JSON.stringify(readBook() || saved),
				),
				sha256 = await checksum(data);
			const blob = new Blob([JSON.stringify({ format, sha256, data })], {
				type: "application/json",
			});
			const url = URL.createObjectURL(blob),
				a = element("a", "");
			a.href = url;
			a.download =
				"erp-lab-handbook-" + new Date().toISOString().slice(0, 10) + ".json";
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			status.textContent =
				"手帳を書き出しました。次の端末でこのファイルを開けます。";
		} catch (e) {
			status.textContent = e.message || String(e);
		}
	};
	fileInput.onchange = async () => {
		const choice = ++revision;
		pending = null;
		apply.hidden = true;
		const file = fileInput.files[0];
		if (!file) {
			status.textContent = "";
			return;
		}
		try {
			valid(file.size > 0 && file.size <= 8 * 1024 * 1024);
			const f = JSON.parse(await file.text());
			valid(f.format === format && typeof f.data === "string");
			if ((await checksum(f.data)) !== f.sha256)
				throw Error(
					"手帳の照合値が一致しません。元のファイルを確認してください。",
				);
			const candidate = JSON.parse(f.data),
				done = validate(candidate);
			const backup = candidate.records.restore?.backup;
			if (backup && (await digest(decodedBytes(backup.data))) !== backup.hash)
				throw Error("復旧演習のバックアップを照合できません。");
			if (choice !== revision) return;
			pending = f.data;
			status.textContent =
				"選んだ手帳　" +
				done +
				" 課題完了。開くとこの端末の進捗が切り替わります。現在の手帳は先に書き出せます。";
			apply.hidden = false;
			apply.focus();
		} catch (e) {
			if (choice === revision) status.textContent = e.message || String(e);
		}
	};
	apply.onclick = async () => {
		if (!pending) return;
		try {
			const imported = JSON.parse(pending);
			imported.generation = handbookId();
			await exclusiveBook(() => {
				if (sessionOnly) throw Error("storage unavailable");
				writeBook(imported);
				if (sessionOnly) throw Error("storage unavailable");
			});
			if (new URLSearchParams(location.search).has("station")) {
				const entry = new URL(location.href);
				entry.searchParams.delete("station");
				entry.searchParams.set("mode", "course");
				location.replace(entry.href);
			} else location.reload();
		} catch {
			status.textContent = "この端末の保存領域に手帳を置けませんでした。";
		}
	};
}
