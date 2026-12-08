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
		for (const page of [a, b]) {
			await page.goto(url);
			await page.locator("#company-code").waitFor();
		}
		async function command(page, text) {
			const input = page.locator("#company-code");
			await input.fill(text);
			await input.press("Enter");
			if (text.startsWith("POST "))
				await page
					.locator("#company-message")
					.filter({
						hasText: new RegExp(
							"登録しました.*" + text.split(" ")[2] + "(?:\\s|$)",
						),
					})
					.waitFor();
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		await command(a, "POST 2026-07-31 PO-A ME21N RIM WHEEL 10 3200 500");
		await command(a, "POST 2026-07-31 PO-B ME21N PO-A WHEEL 4");
		await command(a, "POST 2026-07-31 OTHER-GR MIGO PO-B 1");
		await command(a, "ME23N po-a");
		const result = a.locator(".purchase-results");
		await result.getByRole("heading", { name: /PO-A.*RIM.*WHEEL/ }).waitFor();
		assert.doesNotMatch(await result.innerText(), /PO-B|OTHER-GR/);
		await command(a, "ME23N RIM");
		await result.getByText(/該当発注はありません/).waitFor();
		await command(a, "ME23N *");
		await result.getByRole("button", { name: /^PO-A/ }).press("Enter");
		await a.waitForFunction(() =>
			document.activeElement.matches(".purchase-results h3"),
		);
		const po = result.locator("summary").filter({ hasText: /発注伝票.*PO-A$/ });
		await po.press("Enter");
		await command(b, "POST 2026-07-31 REC MIGO PO-A 6");
		const receipt = result
			.locator("article")
			.filter({ hasText: /入庫参照.*REC/ });
		await receipt
			.first()
			.getByText(/この入庫の残数量 6 個/)
			.waitFor();
		assert.equal(
			await po.evaluate(
				(e) => e.parentElement.open && e === document.activeElement,
			),
			true,
		);
		await command(b, "POST 2026-08-01 BILL bill-part REC 2 6750");
		await command(a, "ME23N PO-A 2026-08-01");
		const line = result.locator("article").filter({ hasText: /請求税抜/ });
		await line.getByText(/6,750円.*350円.*price-variance/).waitFor();
		await line.locator("summary").press("Enter");
		await line.getByRole("cell", { name: "REC", exact: true }).waitFor();
		assert.match(await result.innerText(), /GR\/IR 貸方残高\s*12,800円/);
		await a.reload();
		await line.getByText(/6,750円/).waitFor();
		const date = a.getByLabel("基準日", { exact: true });
		await date.fill("2026-07-31");
		await a
			.locator("#company-output")
			.getByRole("button", { name: "照会", exact: true })
			.press("Enter");
		await result.getByRole("heading", { name: /L001.*2026-07-31/ }).waitFor();
		assert.doesNotMatch(await result.innerText(), /BILL|6,750/);
		const field = a.locator("#company-code");
		await field.fill("ME23N");
		await field.press("F1");
		await a
			.locator("#term-dialog")
			.getByRole("heading", {
				name: "Display Purchase Order - Advanced",
				exact: true,
			})
			.waitFor();
		await a.keyboard.press("Escape");
		await command(a, "COMPANY H001");
		await command(a, "ME23N PO-A");
		await result.getByRole("heading", { name: /H001/ }).waitFor();
		await result.getByText(/該当発注はありません/).waitFor();
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		console.log(
			"ME23N exact ID, distinct vendor, period cutoff, source trace, price block, keyboard selection, peer posting, company scope, F1 and reload verified at 320px.",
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
