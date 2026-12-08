const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	const browser = await launchBrowser();
	try {
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const a = await ctx.newPage(),
			peer = await ctx.newPage();
		for (const page of [a, peer]) {
			await page.goto(url);
			await page.locator("#company-code").waitFor();
		}
		async function run(page, cmd) {
			const input = page.locator("#company-code");
			await input.fill(cmd);
			await input.press("Enter");
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
			if (cmd.startsWith("POST "))
				await page
					.locator("#company-message")
					.filter({ hasText: /登録しました/ })
					.waitFor();
		}
		await run(a, "POST 2026-12-28 RENT expense 120000");
		await run(
			a,
			"POST 2027-01-03 BUYER ar-invoice CLUB SER-17 2027-01-03 2027-01-31 50000",
		);
		await run(a, "POST 2027-01-04 IN cash CLUB 50000 BUYER");
		await run(a, "F.01 2027-01-04 2026-12-31");
		const result = a.locator(".statement-results");
		const item = (code) => result.locator('[data-item="' + code + '"]');
		const overdraft = item("L.OD");
		assert.match(
			await overdraft.locator("summary").innerText(),
			/比較 20,000円/,
		);
		assert.match(
			await overdraft.locator("summary").innerText(),
			/差額 -20,000円/,
		);
		await overdraft.locator("summary").press("Enter");
		const account = overdraft.getByRole("button", { name: /1000.*Bank/ });
		await account.press("Enter");
		await result
			.getByRole("heading", { name: /0L.*2026-12-31.*1000/ })
			.waitFor();
		assert.doesNotMatch(await result.innerText(), /BUYER/);
		await result.getByRole("button", { name: /財務諸表に戻る/ }).press("Enter");
		assert.equal(
			await account.evaluate((e) => e === document.activeElement),
			true,
		);
		await run(a, "W0161 2027-01-04 2027-01-04 MG 0L SYS.PL");
		const profit = item("SYS.PL").locator("summary");
		await profit.focus();
		await run(
			peer,
			"POST 2027-01-04 EST adjust MG BUYER WARRANTY 2027-01-04 5120 D 7500 2400 C 7500",
		);
		await profit.filter({ hasText: "差額 -7,500円" }).waitFor();
		assert.equal(
			await profit.evaluate(
				(e) => e === document.activeElement && e.parentElement.open,
			),
			true,
		);
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await a.reload();
		await profit.filter({ hasText: "差額 -7,500円" }).waitFor();
		await run(a, "COMPANY H001");
		await run(a, "F0708 2027-01-04 2026-12-31 A.CASH");
		assert.match(
			await item("A.CASH").locator("summary").innerText(),
			/比較 30,000円/,
		);
		assert.match(
			await item("A.CASH").locator("summary").innerText(),
			/差額 0円/,
		);
		console.log(
			"Statement comparison: bank reclassification, historical account drilldown, ledger difference, peer refresh, keyboard focus, reload and independent company at 320px passed.",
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
