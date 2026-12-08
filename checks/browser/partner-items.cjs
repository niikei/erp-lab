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
		const errors = [];
		context.on("page", (page) =>
			page.on("pageerror", (e) => errors.push(e.message)),
		);
		async function open() {
			const page = await context.newPage();
			await page.goto(url);
			const gate = page.getByRole("button", { name: "Open the page" });
			if (await gate.isVisible()) await gate.click();
			await page.locator("#company-code").waitFor();
			return page;
		}
		async function command(page, text, expected) {
			const input = page.locator("#company-code");
			await input.fill(text);
			await input.press("Enter");
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
			if (expected)
				await page
					.locator("#company-message")
					.filter({ hasText: expected })
					.waitFor();
		}
		const a = await open(),
			b = await open();
		await command(
			a,
			"POST 2026-07-31 I FB70 AO REF-1 2026-07-31 2026-08-31 10000",
			/登録しました/,
		);
		await command(
			a,
			"POST 2026-07-31 S FB60 AO BILL 2026-07-31 2026-08-20 6000",
			/登録しました/,
		);
		await command(a, "POST 2026-08-01 P CASH AO 9000", /登録しました/);
		await command(a, "POST 2026-08-02 R RESIDUAL I P", /登録しました/);
		await command(a, "FBL5N AO ALL 2026-08-03");
		const pane = a.locator("#company-output");
		const item = (id) => pane.locator('[data-doc="' + id + '"]');
		assert.equal(await item("S").count(), 0);
		await item("R").getByText("未消込", { exact: true }).waitFor();
		await command(b, "POST 2026-08-03 Z RESET R", /登録しました/);
		await item("R").getByText("残余明細の取消", { exact: true }).waitFor();
		await item("I").getByText("未消込", { exact: true }).waitFor();
		const reset = item("I")
			.locator("details")
			.filter({ has: a.locator("summary", { hasText: "消込取消　Z" }) });
		await reset.locator("summary").press("Enter");
		await reset.getByRole("cell", { name: "R", exact: true }).waitFor();
		await a.reload();
		await item("R").getByText("残余明細の取消", { exact: true }).waitFor();
		assert.equal(await pane.getByLabel("状態").inputValue(), "ALL");
		assert.equal(await pane.getByLabel("基準日").inputValue(), "2026-08-03");
		await command(a, "F0711 AO CLEARED 2026-08-02");
		await item("I").getByText("消込済", { exact: true }).waitFor();
		assert.equal(await item("R").count(), 0);
		assert.doesNotMatch(await pane.innerText(), /消込取消/);
		await command(a, "FBL5N AO OPEN 2026-02-30", /基準日/);
		await item("I").getByText("消込済", { exact: true }).waitFor();
		await command(a, "F0712 * OPEN 2026-07-31");
		await item("S")
			.getByText(/貸方 6,000 円/)
			.waitFor();
		assert.equal(await item("I").count(), 0);
		await pane.getByRole("link", { name: "基準日" }).press("Enter");
		await a
			.getByRole("dialog")
			.filter({ hasText: /key date/i })
			.waitFor();
		await a.keyboard.press("Escape");
		assert.equal(
			await pane
				.getByLabel("基準日")
				.evaluate((el) => el === document.activeElement),
			true,
		);
		// ALL is also a legal account master name in the legacy one-argument syntax.
		await command(
			b,
			"POST 2026-08-04 RESERVED FB70 ALL S-ALL 2026-08-04 2026-08-31 123",
			/登録しました/,
		);
		await a.locator("#company-day").fill("2026-08-04");
		await command(a, "FBL5N ALL");
		assert.equal(await pane.locator(".partner-line").count(), 1);
		await item("RESERVED").waitFor();
		await command(a, "FBL5N AO 2026-07-30");
		await pane.getByText("該当する明細はありません。").waitFor();
		assert.equal(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		assert.deepEqual(errors, []);
		console.log(
			"Partner items: dated status, residual withdrawal, cross-tab reset, aliases, reload, drill-down, glossary, keyboard and 320px layout passed.",
		);
	} finally {
		await browser.close();
		if (server) server.close();
	}
}
main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
