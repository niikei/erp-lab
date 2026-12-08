const worker = new Worker(new URL("./worker.js", import.meta.url), {
	type: "module",
});
let serial = 0;
const pending = new Map();
let failed = "";
function stop(reason) {
	failed = reason;
	for (const item of pending.values()) item.reject(new Error(reason));
	pending.clear();
}
worker.onerror = (e) =>
	stop(e.message || "会計エンジンを起動できませんでした。");
worker.onmessageerror = () =>
	stop("会計エンジンの結果を読み取れませんでした。");
worker.onmessage = ({ data }) => {
	const call = pending.get(data.id);
	if (!call) return;
	pending.delete(data.id);
	if (data.error) call.reject(new Error(data.error));
	else call.resolve(data.value);
};
function call(payload, transfers = []) {
	if (failed) return Promise.reject(new Error(failed));
	const id = ++serial;
	return new Promise((resolve, reject) => {
		pending.set(id, { resolve, reject });
		worker.postMessage({ id, ...payload }, transfers);
	});
}

const url = new URL(location.href);
let selected = url.searchParams.get("case") || "month-two",
	catalog = {};
function selectLedger(key) {
	url.searchParams.set("case", key);
	url.searchParams.delete("report");
	url.searchParams.delete("day");
	location.assign(url);
}
function showError(error) {
	document.querySelector("#notice").textContent =
		error.message || String(error);
}
async function examination(payload, transfers = []) {
	const examiner = new Worker(new URL("./grade-worker.js", import.meta.url), {
		type: "module",
	});
	try {
		return await new Promise((resolve, reject) => {
			examiner.onerror = (e) =>
				reject(new Error(e.message || "採点器を読み込めませんでした。"));
			examiner.onmessage = ({ data }) =>
				data.error ? reject(new Error(data.error)) : resolve(data.value);
			examiner.postMessage(payload, transfers);
		});
	} finally {
		examiner.terminate();
	}
}
function yearSeed(key) {
	const match = /^year-end-([1-9][0-9]{0,9})(?:\.db)?$/.exec(key);
	if (!match) return 0;
	const n = Number(match[1]);
	return n <= 2147483647 ? n : 0;
}
async function start() {
	const [builtins, files, years] = await Promise.all([
		fetch(new URL("./cases.json", import.meta.url)).then((r) => {
			if (!r.ok) throw new Error("演習一覧を読み込めませんでした。");
			return r.json();
		}),
		call({ op: "files" }),
		call({ op: "years" }),
	]);
	catalog = builtins;
	for (const file of files)
		catalog[file.key] = { title: file.title, events: "", imported: true };
	for (const entry of years) catalog[entry.key] = entry;
	const seed = yearSeed(selected);
	if (seed && !Object.hasOwn(catalog, selected)) {
		const entry = await examination({ op: "generate", seed });
		await call({ op: "remember-year", key: selected, entry });
		catalog[selected] = entry;
	}
	if (!Object.hasOwn(catalog, selected)) {
		if (selected.startsWith("file-"))
			throw new Error(
				"この帳簿はこのブラウザに保存されていません。元の SQLite ファイルを開いてください。",
			);
		selected = "month-two";
	}
	const selector = document.querySelector("#exercise");
	for (const [value, entry] of Object.entries(catalog))
		selector.add(
			new Option(
				entry.imported ? entry.title + " · " + value.slice(5, 13) : entry.title,
				value,
			),
		);
	selector.value = selected;
	selector.onchange = () => selectLedger(selector.value);
	const evidence = catalog[selected].evidence;
	if (evidence) {
		const section = document.querySelector("#exam-evidence");
		section.hidden = false;
		if (catalog[selected].year_seed)
			section.querySelector("summary").textContent =
				"年度決算の証憑綴り（" + evidence.length + "件）";
		for (const row of evidence) {
			const dt = document.createElement("dt"),
				dd = document.createElement("dd");
			dt.textContent = [row.date, row.reference, row.issuer]
				.filter(Boolean)
				.join(" · ");
			dd.textContent = row.note;
			section.querySelector("dl").append(dt, dd);
		}
	}
}
const ready = start().catch((error) => {
	showError(error);
	throw error;
});
export async function api(route, params, options) {
	await ready;
	return call({
		key: selected,
		seed: catalog[selected].events,
		route,
		query: new URLSearchParams(params || {}).toString(),
		body: options?.body,
	});
}

document.querySelector("#import-ledger").onchange = async (event) => {
	const file = event.target.files[0];
	if (!file) return;
	const control = event.target;
	control.disabled = true;
	try {
		if (file.size > 64 * 1024 * 1024)
			throw new Error("ブラウザで開ける SQLite 帳簿は64 MiBまでです。");
		const bytes = new Uint8Array(await file.arrayBuffer());
		const key = await call({ op: "import", name: file.name, bytes }, [
			bytes.buffer,
		]);
		selectLedger(key);
	} catch (error) {
		showError(error);
		control.value = "";
	} finally {
		control.disabled = false;
	}
};
document.querySelector("#export-ledger").onclick = async () => {
	try {
		await ready;
		const bytes = await call({
			key: selected,
			seed: catalog[selected].events,
			route: "snapshot",
			query: "",
		});
		const blobUrl = URL.createObjectURL(
			new Blob([bytes], { type: "application/vnd.sqlite3" }),
		);
		const link = document.createElement("a");
		link.href = blobUrl;
		link.download = catalog[selected].imported
			? catalog[selected].title
			: selected + ".db";
		link.click();
		setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
	} catch (error) {
		showError(error);
	}
};

const grading = document.querySelector("#grade-exam");
const seedInput = document.querySelector("#exam-seed");
ready
	.then(() => {
		const entry = catalog[selected];
		document.querySelector("#exam-marking").hidden =
			selected !== "monthly-exam" && !entry.year_seed && !entry.imported;
		document.querySelector("#new-year-exam").hidden = !entry.year_seed;
		document.querySelector("#imported-exam-seed").hidden = !entry.imported;
		if (entry.imported && yearSeed(entry.title))
			seedInput.value = yearSeed(entry.title);
		function buttonLabel() {
			grading.textContent =
				entry.year_seed || seedInput.value
					? "年度決算を採点"
					: "月次試験を採点";
		}
		buttonLabel();
		seedInput.oninput = buttonLabel;
	})
	.catch(showError);
document.querySelector("#new-year-exam").onclick = () => {
	const random = crypto.getRandomValues(new Uint32Array(1))[0];
	selectLedger("year-end-" + (1 + (random % 2147483646)));
};
grading.onclick = async () => {
	const panel = document.querySelector("#exam-marks");
	grading.disabled = true;
	panel.textContent = "帳簿の写しを採点しています…";
	try {
		if (!seedInput.validity.valid)
			throw new Error(
				"年度決算の演習番号は 1 から 2147483647 の整数を指定してください。",
			);
		const bytes = await call({
			key: selected,
			seed: catalog[selected].events,
			route: "snapshot",
			query: "",
		});
		const seed = catalog[selected].year_seed || Number(seedInput.value) || 0;
		const marks = await examination({ op: "grade", seed, bytes }, [
			bytes.buffer,
		]);
		const score = document.createElement("strong"),
			rows = document.createElement("ul");
		score.textContent = marks.reduce((sum, m) => sum + m.points, 0) + " / 100";
		for (const mark of marks) {
			const li = document.createElement("li");
			li.textContent =
				mark.points +
				" / " +
				mark.maximum +
				"　" +
				mark.label +
				(mark.reason ? "　" + mark.reason : "");
			rows.append(li);
		}
		panel.replaceChildren(score, rows);
	} catch (error) {
		panel.textContent = error.message || String(error);
	} finally {
		grading.disabled = false;
	}
};
