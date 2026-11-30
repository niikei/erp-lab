const catalog = await fetch("./cases.json").then((r) => {
	if (!r.ok) throw new Error("演習一覧を読み込めませんでした。");
	return r.json();
});
const url = new URL(location.href);
const key = url.searchParams.get("case") || "month-two";
const selected = Object.hasOwn(catalog, key) ? key : "month-two";
const selector = document.querySelector("#exercise");
for (const [value, entry] of Object.entries(catalog))
	selector.add(new Option(entry.title, value));
selector.value = selected;
selector.onchange = () => {
	url.searchParams.set("case", selector.value);
	url.searchParams.delete("report");
	url.searchParams.delete("day");
	location.assign(url);
};
const worker = new Worker("./worker.js", { type: "module" });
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
function send(route, query, body) {
	if (failed) return Promise.reject(new Error(failed));
	const id = ++serial;
	return new Promise((resolve, reject) => {
		pending.set(id, { resolve, reject });
		worker.postMessage({
			id,
			key: selected,
			seed: catalog[selected].events,
			route,
			query,
			body,
		});
	});
}
export function api(route, params, options) {
	return send(
		route,
		new URLSearchParams(params || {}).toString(),
		options?.body,
	);
}

const download = document.querySelector("#export-ledger");
download.onclick = async () => {
	try {
		const bytes = await send("snapshot", "");
		const blobUrl = URL.createObjectURL(
			new Blob([bytes], { type: "application/vnd.sqlite3" }),
		);
		const link = document.createElement("a");
		link.href = blobUrl;
		link.download = selected + ".db";
		link.click();
		setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
	} catch (e) {
		document.querySelector("#notice").textContent = e.message;
	}
};
