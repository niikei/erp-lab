// The guest has only QuickJS intrinsics and the numeric examples. Install no
// browser bindings or module loader. Return primitive numbers to the grader.
import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
self.onmessage = async ({ data }) => {
	let runtime, context;
	try {
		const engine = await newQuickJSWASMModuleFromVariant(variant);
		runtime = engine.newRuntime();
		runtime.setMemoryLimit(8 * 1024 * 1024);
		runtime.setMaxStackSize(256 * 1024);
		const deadline = Date.now() + 700;
		runtime.setInterruptHandler(() => Date.now() > deadline);
		context = runtime.newContext();
		const values = [];
		for (const rows of data.examples) {
			const result = context.evalCode(
				"((rows) => (" + data.source + "\n))(" + JSON.stringify(rows) + ")",
				"exercise.js",
				{ type: "global" },
			);
			if (result.error) {
				result.error.dispose();
				throw Error(
					"式を評価できませんでした。構文・計算量・使用した名前を確認してください。",
				);
			}
			try {
				if (context.typeof(result.value) !== "number")
					throw Error("結果は数値で返してください。");
				values.push(context.getNumber(result.value));
			} finally {
				result.value.dispose();
			}
		}
		self.postMessage({ values });
	} catch (e) {
		self.postMessage({ error: e.message || "式を評価できませんでした。" });
	} finally {
		context?.dispose();
		runtime?.dispose();
	}
};
