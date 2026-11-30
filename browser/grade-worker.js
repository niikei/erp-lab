import init, { BrowserLedger } from "./fi_ledger_lab.js";
import { loadPyodide } from "./python/pyodide.mjs";

async function source(name) {
	const res = await fetch(new URL(name, import.meta.url));
	if (!res.ok) throw new Error("試験資料を読み込めませんでした。");
	return res.text();
}
self.onmessage = async ({ data }) => {
	try {
		const [py, , code, starter] = await Promise.all([
			loadPyodide({ indexURL: new URL("./python/", import.meta.url).href }),
			init(),
			source("./grade.py"),
			source("./starter.erp"),
		]);
		const fs = py.FS;
		fs.mkdir("/exam");
		fs.writeFile("/exam/grade.py", code);
		fs.writeFile("/exam/starter.erp", starter);
		fs.writeFile("/exam/submission.db", data);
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
		const marks = await py.runPythonAsync(`
import json, sys
from pathlib import Path
sys.path.insert(0, "/exam")
import grade
from local_erp import execute
def wasm_erp(action, path, *args):
    fields = [str(a) for a in args] + ["", ""]
    try:
        return execute(action, str(path), fields[0], fields[1])
    except Exception as error:
        raise grade.EvidenceError(str(error)) from error
result = grade.grade(Path("/exam/submission.db"), wasm_erp)
json.dumps([dict(points=p, maximum=r[0], label=label, reason=reason)
            for (p,label,reason),r in zip(result,grade.RUBRIC)], ensure_ascii=False)
`);
		self.postMessage({ marks: JSON.parse(marks) });
	} catch (error) {
		self.postMessage({ error: error.message || String(error) });
	}
};
