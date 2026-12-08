import init, { BrowserLedger } from "./fi_ledger_lab.js";
import { loadPyodide } from "./python/pyodide.mjs";

async function source(name) {
	const res = await fetch(new URL(name, import.meta.url));
	if (!res.ok) throw new Error("試験資料を読み込めませんでした。");
	return res.text();
}
self.onmessage = async ({ data }) => {
	try {
		const files = [
			"grade.py",
			"starter.erp",
			"year_end.py",
			"browser_adapter.py",
		];
		const [py, sources] = await Promise.all([
			loadPyodide({ indexURL: new URL("./python/", import.meta.url).href }),
			Promise.all(files.map((name) => source("./" + name))),
		]);
		const fs = py.FS;
		fs.mkdir("/exam");
		for (const [i, name] of files.entries())
			fs.writeFile("/exam/" + name, sources[i]);
		py.globals.set("exam_seed", data.seed || 0);
		py.runPython(
			'import sys; sys.path.insert(0, "/exam"); import browser_adapter',
		);
		if (data.op === "generate") {
			self.postMessage({
				value: JSON.parse(py.runPython("browser_adapter.worksheet(exam_seed)")),
			});
			return;
		}
		await init();
		fs.writeFile("/exam/submission.db", data.bytes);
		// The Python grader owns the temporary SQLite copies and the independent
		// table comparisons. Its CLI calls use the same Rust engine as posting.
		py.registerJsModule("local_erp", {
			execute(action, path, arg1, arg2) {
				const exists = fs.analyzePath(path).exists;
				if (!exists && action !== "init")
					throw new Error("帳簿を読み取れませんでした。");
				const engine = new BrowserLedger(
					exists ? fs.readFile(path) : new Uint8Array(),
					"",
				);
				try {
					if (action === "report") {
						const params = new URLSearchParams({
							day: arg1,
							name: arg2,
						}).toString();
						const grid = JSON.parse(engine.query("/api/report", params));
						return (
							[grid.columns, ...grid.rows]
								.map((row) => row.join("\t"))
								.join("\n") + "\n"
						);
					}
					if (action !== "init" && action !== "run")
						throw new Error("unsupported grading action: " + action);
					const output =
						action === "run"
							? engine.replay(fs.readFile(arg1, { encoding: "utf8" }))
							: "";
					fs.writeFile(path, engine.snapshot());
					return output;
				} finally {
					engine.free();
				}
			},
		});
		const marks = py.runPython("browser_adapter.assess_snapshot(exam_seed)");
		self.postMessage({ value: JSON.parse(marks) });
	} catch (error) {
		self.postMessage({ error: error.message || String(error) });
	}
};
