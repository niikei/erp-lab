import init, { BrowserLedger } from "./fi_ledger_lab.js";

const ready = init();
let connection;
let current;
let revision = 0;
let currentCase = "";
let migrationPending = false;

function storage() {
	if (!connection)
		connection = new Promise((resolve, reject) => {
			const req = indexedDB.open("erp-lab-exercises", 1);
			req.onupgradeneeded = () => req.result.createObjectStore("ledgers");
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
	return connection;
}

async function load(key) {
	const db = await storage();
	return new Promise((resolve, reject) => {
		const tx = db.transaction("ledgers");
		const req = tx.objectStore("ledgers").get(key);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function metadata(prefix) {
	const db = await storage();
	return new Promise((resolve, reject) => {
		const req = db
			.transaction("ledgers")
			.objectStore("ledgers")
			.getAll(IDBKeyRange.bound(prefix, prefix + "\uffff"));
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function rememberYear(key, entry) {
	const db = await storage();
	return new Promise((resolve, reject) => {
		const tx = db.transaction("ledgers", "readwrite");
		tx.objectStore("ledgers").put({ key, ...entry }, "year-meta/" + key);
		tx.oncomplete = () => resolve(true);
		tx.onabort = () => reject(tx.error);
	});
}

async function fromFile(bytes, name) {
	await ready;
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
	const key =
		"file-" + Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
	const engine = BrowserLedger.from_file(bytes);
	let image;
	try {
		image = engine.snapshot();
	} finally {
		engine.free();
	}
	const db = await storage();
	return new Promise((resolve, reject) => {
		const tx = db.transaction("ledgers", "readwrite"),
			store = tx.objectStore("ledgers");
		const req = store.getKey(key);
		req.onsuccess = () => {
			if (req.result !== undefined) return;
			store.add({ revision: 1, bytes: image }, key);
			store.add({ key, title: name }, "file-meta/" + key);
		};
		tx.oncomplete = () => resolve(key);
		tx.onabort = () =>
			reject(tx.error || new Error("帳簿を保存できませんでした。"));
	});
}

// Compare the revision and write the SQLite image in one IndexedDB transaction.
// Other tabs may have posted between our read and the attempted save.
async function save(key, expected, bytes) {
	const db = await storage();
	return new Promise((resolve, reject) => {
		const tx = db.transaction("ledgers", "readwrite");
		const store = tx.objectStore("ledgers");
		let accepted = false;
		const req = store.get(key);
		req.onsuccess = () => {
			if ((req.result?.revision || 0) === expected) {
				store.put({ revision: expected + 1, bytes }, key);
				accepted = true;
			}
		};
		tx.oncomplete = () => resolve(accepted);
		tx.onabort = () =>
			reject(
				tx.error || new Error("このブラウザに帳簿を保存できませんでした。"),
			);
	});
}

function discard() {
	current?.free();
	current = undefined;
	migrationPending = false;
	currentCase = "";
	revision = 0;
}

async function request({ key, seed, route, query, body }) {
	await ready;
	for (let attempt = 0; attempt < 6; attempt++) {
		const stored = await load(key);
		if (!stored && key.startsWith("file-"))
			throw new Error("保存した帳簿を読み取れませんでした。");
		const at = stored?.revision || 0;
		if (!current || currentCase !== key || revision !== at) {
			discard();
			current = new BrowserLedger(stored?.bytes || new Uint8Array(), seed);
			currentCase = key;
			migrationPending = current.upgraded();
			revision = at;
		}
		try {
			const result =
				route === "snapshot"
					? current.snapshot()
					: JSON.parse(
							body === undefined
								? current.query(route, query)
								: current.change(route, body),
						);
			const writes =
				(route === "/api/post" && result.posted) ||
				(route === "/api/bank-file" &&
					JSON.parse(body).commit &&
					result.status !== "already imported");
			if (stored && !writes && !migrationPending) return result;
			if (await save(key, at, current.snapshot())) {
				revision = at + 1;
				migrationPending = false;
				return result;
			}
		} catch (error) {
			discard();
			throw error;
		}
		discard();
	}
	throw new Error(
		"ほかのタブで帳簿が更新されました。同じ伝票番号でもう一度実行してください。",
	);
}

let queue = Promise.resolve();
self.onmessage = ({ data }) => {
	queue = queue.then(async () => {
		try {
			let value;
			switch (data.op) {
				case "files":
					value = await metadata("file-meta/");
					break;
				case "years":
					value = await metadata("year-meta/");
					break;
				case "remember-year":
					value = await rememberYear(data.key, data.entry);
					break;
				case "import":
					value = await fromFile(data.bytes, data.name);
					break;
				default:
					value = await request(data);
			}
			self.postMessage(
				{ id: data.id, value },
				value instanceof Uint8Array ? [value.buffer] : [],
			);
		} catch (error) {
			self.postMessage({ id: data.id, error: error.message || String(error) });
		}
	});
};
