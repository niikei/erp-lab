// Older releases overwrite their entire snapshot. Import it once into a separate
// key so an open tab running an earlier release cannot undo a later posting.
const saveKey = "erp-lab-academy-2",
	legacySaveKey = "erp-lab-academy-1";
let sessionOnly = !localRecordsAllowed,
	mutexDb,
	webLocksUnavailable = false;
const tabDeskRegisters = new Map();
// The optional callback runs inside the same transaction as its write. A null
// result acknowledges an identical, already recorded request without appending.
async function deskRegister(key, change) {
	if (!companyStore) {
		const rows = tabDeskRegisters.get(key) || [];
		const row = change?.(rows);
		if (row) tabDeskRegisters.set(key, [...rows, row]);
		return tabDeskRegisters.get(key) || rows;
	}
	return new Promise((resolve, reject) => {
		const tx = companyStore.transaction(
			"companies",
			change ? "readwrite" : "readonly",
		);
		const store = tx.objectStore("companies");
		const req = store.get(key);
		let rows, issue;
		req.onsuccess = () => {
			rows = req.result || [];
			if (change)
				try {
					const row = change(rows);
					if (row) {
						rows = [...rows, row];
						store.put(rows, key);
					}
				} catch (e) {
					issue = e;
					tx.abort();
				}
		};
		tx.oncomplete = () => resolve(rows);
		tx.onabort = () =>
			reject(
				issue || tx.error || Error("業務記録を読み書きできませんでした。"),
			);
	});
}
function notifyRegisterChange(key, version) {
	if (!companyStore) return;
	if (companyChannel) companyChannel.postMessage(key);
	else
		try {
			localStorage.setItem(key, String(version));
		} catch {}
}
function handbookId() {
	return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
		n.toString(16).padStart(8, "0"),
	).join("");
}
function storageStatus() {
	document.getElementById("storage").textContent = sessionOnly
		? "このタブに記録中。手帳を書き出して保存できます。"
		: "この端末に保存済み";
}
function readBook(key = saveKey, initial = false) {
	if (!localRecordsAllowed || (sessionOnly && !initial)) return null;
	try {
		return JSON.parse(localStorage.getItem(key) || "null");
	} catch {
		sessionOnly = true;
		storageStatus();
		return null;
	}
}
function writeBook(state) {
	if (!sessionOnly)
		try {
			localStorage.setItem(saveKey, JSON.stringify(state));
		} catch {
			sessionOnly = true;
		}
	storageStatus();
}
// Each normal action may compute asynchronously (for example the backup hash).
// On browsers without Web Locks, an exclusive IndexedDB transaction serializes
// the same critical section. No progress data is stored in the mutex database.
async function exclusiveBook(action) {
	if (sessionOnly) return action();
	let entered = false;
	if (!webLocksUnavailable) {
		try {
			if (navigator.locks)
				return await navigator.locks.request(saveKey, () => {
					entered = true;
					return action();
				});
		} catch (e) {
			if (entered) throw e;
		}
		webLocksUnavailable = true;
	}
	try {
		mutexDb ??= new Promise((resolve, reject) => {
			const req = indexedDB.open("erp-lab-handbook-lock", 1);
			req.onupgradeneeded = () => req.result.createObjectStore("lock");
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
		await mutexDb;
	} catch {
		sessionOnly = true;
		storageStatus();
		return action();
	}
	return new Promise((resolve, reject) => {
		mutexDb
			.then((db) => {
				const tx = db.transaction("lock", "readwrite"),
					store = tx.objectStore("lock");
				let finished = false,
					value,
					error,
					started = false;
				function keep() {
					store.get("writer").onsuccess = () => {
						if (!started) {
							started = true;
							Promise.resolve()
								.then(action)
								.then(
									(v) => {
										value = v;
										finished = true;
									},
									(e) => {
										error = e;
										finished = true;
									},
								);
						}
						if (!finished) keep();
					};
				}
				tx.oncomplete = () => (error ? reject(error) : resolve(value));
				tx.onabort = () => reject(tx.error);
				keep();
			})
			.catch(reject);
	});
}
const saved = await exclusiveBook(() => {
	const current = readBook(saveKey, true);
	if (
		current?.generation &&
		Number.isSafeInteger(current.seed) &&
		current.records
	) {
		storageStatus();
		return current;
	}
	const state = current || readBook(legacySaveKey, true) || {};
	if (!Number.isSafeInteger(state.seed))
		state.seed = Math.floor(Math.random() * 1000000);
	state.records ??= {};
	state.generation = handbookId();
	writeBook(state);
	return state;
});
