const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");

async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	const browser = await launchBrowser();
	try {
		const context = await browser.newContext({
			viewport: { width: 320, height: 750 },
		});
		const a = await context.newPage(),
			b = await context.newPage();
		for (const p of [a, b]) {
			await p.goto(url);
			await p.locator("#company-code").waitFor();
		}
		async function run(p, text, result) {
			const field = p.locator("#company-code");
			await field.fill(text);
			await field.press("Enter");
			if (result)
				await p
					.locator("#company-message")
					.filter({ hasText: result })
					.waitFor();
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		for (const [id, op] of [
			["INV-A", "ap-invoice METAL A 2026-07-31 2026-07-31 600"],
			["PLAN-A", "pay-propose METAL 2026-08-02"],
			["INV-B", "ap-invoice WHEEL B 2026-07-31 2026-07-31 900"],
			["PLAN-B", "pay-propose WHEEL 2026-08-02"],
		])
			await run(
				a,
				"POST 2026-07-31 " + id + " " + op,
				new RegExp("登録しました.*" + id),
			);
		await run(a, "F110 HISTORY PLAN-A");
		const output = a.locator("#company-output");
		await output.getByText(/PLAN-A.*実行前/).waitFor();
		assert.equal(await output.locator("[data-invoice]").count(), 1);
		const summary = output.getByText("請求伝票　INV-A", { exact: true });
		await summary.press("Enter");
		await output
			.getByText(/2026-07-31.*ap-invoice.*METAL/)
			.first()
			.waitFor();
		await run(b, "POST 2026-07-31 RUN-A pay-run PLAN-A", /登録しました/);
		await output.getByText(/PLAN-A.*実行済/).waitFor();
		assert.equal(
			await summary.evaluate(
				(el) => el.parentElement.open && el === document.activeElement,
			),
			true,
		);
		await run(a, "F0770 PLAN-A 2026-08-01");
		await output.getByText(/PLAN-A.*実行済/).waitFor();
		await output.getByText(/この請求の預金仕訳 -600円.*未照合/).waitFor();
		await run(
			b,
			"POST 2026-08-01 LINE bank-line BANK-A OUT 600",
			/登録しました/,
		);
		await run(
			b,
			"POST 2026-08-01 MATCH reconcile LINE RUN-A.1",
			/登録しました/,
		);
		await output.getByText("銀行照合　MATCH", { exact: true }).waitFor();
		await run(b, "POST 2026-08-02 RESET unmatch MATCH", /登録しました/);
		await run(a, "F0770 PLAN-A 2026-08-02");
		await output.getByText(/この請求の預金仕訳 -600円.*未照合/).waitFor();
		await run(a, "F0770 PLAN-A 2026-08-01");
		await output.getByText("銀行照合　MATCH", { exact: true }).waitFor();
		await a.reload();
		await output.getByText("銀行照合　MATCH", { exact: true }).waitFor();
		assert.equal(
			await output.getByLabel("支払案ID", { exact: true }).inputValue(),
			"PLAN-A",
		);
		await run(
			b,
			"POST 2026-08-03 NEW-MATCH reconcile LINE RUN-A.1",
			/登録しました/,
		);
		await run(a, "F0770 PLAN-A 2026-08-03");
		await output.getByText("銀行照合　NEW-MATCH", { exact: true }).waitFor();
		await run(a, "F6782 PLAN-A 2026-07-31");
		await output.getByText(/選定記録.*due-before-next-run/).waitFor();
		await run(a, "F110 HISTORY PLAN-A 2026-07-30");
		await output.getByText(/該当する支払案はありません/).waitFor();
		await run(a, "F110 HISTORY UNKNOWN");
		await output.getByText(/該当する支払案はありません/).waitFor();
		await run(a, "F110 HISTORY *");
		assert.equal(await output.locator("[data-invoice]").count(), 2);
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		console.log(
			"Two suppliers, exact proposal selection, source drilldown, historical run and negative bank movement passed.",
		);
	} finally {
		await browser.close();
		server?.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
