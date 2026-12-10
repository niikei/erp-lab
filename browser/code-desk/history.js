// Each submitted answer updates one stable question ID in one read/write transaction.
function quizHistory() {
	const counts = new Map();
	let db,
		persistent = false;
	function query(request) {
		return new Promise((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
	}
	async function refresh() {
		if (!persistent) return;
		try {
			const rows = await query(
				db.transaction("counts").objectStore("counts").getAll(),
			);
			for (const row of rows) counts.set(row.id, row);
		} catch {
			persistent = false;
		}
	}
	async function open() {
		if (!localRecordsAllowed) return;
		try {
			const req = indexedDB.open("erp-lab-code-desk-history", 1);
			req.onupgradeneeded = () =>
				req.result.createObjectStore("counts", { keyPath: "id" });
			db = await query(req);
			db.onversionchange = () => {
				db.close();
				persistent = false;
			};
			persistent = true;
			await refresh();
		} catch {
			persistent = false;
		}
	}
	const get = (id) => counts.get(id) || { id, attempts: 0, correct: 0 };
	async function record(id, hit) {
		const updated = (old) => ({
			id,
			attempts: old.attempts + 1,
			correct: old.correct + Number(hit),
			lastCorrect: hit,
		});
		if (persistent) {
			try {
				const row = await new Promise((resolve, reject) => {
					const tx = db.transaction("counts", "readwrite"),
						store = tx.objectStore("counts");
					let result;
					const req = store.get(id);
					req.onsuccess = () => {
						result = updated(req.result || get(id));
						store.put(result);
					};
					tx.oncomplete = () => resolve(result);
					tx.onabort = () => reject(tx.error);
				});
				counts.set(id, row);
				return row;
			} catch {
				persistent = false;
			}
		}
		const row = updated(get(id));
		counts.set(id, row);
		return row;
	}
	const weak = (id) => {
		const r = get(id);
		return r.attempts > 0 && (!r.lastCorrect || r.correct / r.attempts < 0.75);
	};
	return { get, open, refresh, record, weak, isPersistent: () => persistent };
}
