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
			viewport: { width: 320, height: 780 },
		});
		const a = await context.newPage(),
			b = await context.newPage();
		for (const p of [a, b]) {
			await p.goto(url);
			await p.locator("#company-code").waitFor();
		}
		async function command(p, cmd, receipt) {
			const field = p.locator("#company-code");
			await field.fill(cmd);
			await field.press("Enter");
			if (receipt)
				await p
					.locator("#company-message")
					.filter({ hasText: receipt })
					.waitFor();
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		await command(a, "POST 2026-07-31 FEE expense 1000", /登録しました/);
		await command(a, "FAGLB03 1000");
		const out = a.locator(".balance-results");
		await out.getByRole("heading", { name: /1000.*Bank/ }).waitFor();
		assert.doesNotMatch(await out.innerText(), /Operating expenses/);
		const month = (id) => out.locator('[data-period="' + id + '"]');
		assert.match(
			await month("2026-07").locator(":scope > summary").innerText(),
			/99,000円/,
		);
		await command(b, "POST 2026-08-01 AUG expense 300", /登録しました/);
		await command(a, "F0707A 1000 2026-08-01");
		const late = month("2026-08");
		const line = late.locator("details summary").filter({ hasText: /AUG$/ });
		await line.press("Enter");
		await late
			.locator("p")
			.filter({ hasText: /2026-08-01.*expense.*300/ })
			.waitFor();
		await command(
			b,
			"POST 2026-08-01 ADJ adjust MG AUG CHECK 2026-08-01 5120 D 470 2400 C 470",
			/登録しました/,
		);
		await command(b, "POST 2026-08-01 AUG2 expense 100", /登録しました/);
		await late.locator("summary").filter({ hasText: /AUG2$/ }).waitFor();
		assert.equal(
			await line.evaluate(
				(el) => document.activeElement === el && el.parentElement.open,
			),
			true,
		);
		await command(a, "FAGLB03 5120 2026-08-01 0L");
		await late.getByText("この期間の転記は0件です。").waitFor();
		await command(a, "FAGLB03 5120 2026-08-01 MG");
		await late.locator("summary").filter({ hasText: /ADJ$/ }).waitFor();
		assert.match(await late.innerText(), /470円/);
		await a.reload();
		await late.locator("summary").filter({ hasText: /ADJ$/ }).waitFor();
		await command(a, "FAGLB03 9999");
		await out.getByText(/該当する番号はありません/).waitFor();
		await command(a, "FAGLB03 * 2026-08-01");
		await out.getByRole("button", { name: "5120", exact: true }).press("Enter");
		await out.getByRole("heading", { name: /0L.*5120/ }).waitFor();
		await command(a, "COMPANY H001");
		await command(a, "F0707A 1000 2026-08-01");
		await out.getByRole("heading", { name: /H001.*1000/ }).waitFor();
		assert.match(await late.innerText(), /30,000円/);
		assert.doesNotMatch(await out.innerText(), /AUG2|FEE/);
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		console.log(
			"Exact G/L key, historical totals, zero-activity months, 0L and MG, live source focus, independent company, reload and keyboard drilldown verified at 320px.",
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
