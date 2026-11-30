import init, { BrowserLedger } from "./fi_ledger_lab.js";

const ready = init();
let connection;
let current;
let revision = 0;
let currentCase = "";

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
	currentCase = "";
	revision = 0;
}

async function request({ key, seed, route, query, body }) {
	await ready;
	for (let attempt = 0; attempt < 6; attempt++) {
		const stored = await load(key);
		const at = stored?.revision || 0;
		if (!current || currentCase !== key || revision !== at) {
			discard();
			current = new BrowserLedger(stored?.bytes || new Uint8Array(), seed);
			currentCase = key;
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
			if (stored && !writes) return result;
			if (await save(key, at, current.snapshot())) {
				revision = at + 1;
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
			const value = await request(data);
			self.postMessage(
				{ id: data.id, value },
				value instanceof Uint8Array ? [value.buffer] : [],
			);
		} catch (error) {
			self.postMessage({ id: data.id, error: error.message || String(error) });
		}
	});
};
