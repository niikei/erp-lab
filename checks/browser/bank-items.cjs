const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const browser = await launchBrowser(),
		server = process.env.ACADEMY_URL ? null : await serve();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const context = await browser.newContext({
			viewport: { width: 320, height: 740 },
		});
		const a = await context.newPage(),
			b = await context.newPage();
		await Promise.all([a.goto(url), b.goto(url)]);
		async function command(page, raw) {
			const field = page.locator("#company-code");
			await field.fill(raw);
			await field.press("Enter");
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
			if (raw.startsWith("POST "))
				assert.match(
					await page.locator("#company-message").innerText(),
					/登録しました/,
				);
		}
		for (const row of [
			"LEFT pool-lend H001 REF-A 40000",
			"RIGHT pool-lend H001 REF-B 40000",
			"BANK-B bank-line REF-B OUT 40000",
			"INV ar-invoice CORAL SVC 2026-10-31 2026-11-20 30000",
			"PAY cash CORAL 30000 INV",
			"FEE journal REM-61 2026-10-31 5100 D 300 1000 C 300",
			"NET bank-line REM-61 IN 29700",
		])
			await command(a, "POST 2026-10-31 " + row);
		await command(a, "F1520 2026-10-31 BANK-B");
		const out = a.locator("#company-output"),
			choose = (name) => out.getByRole("checkbox", { name });
		const accept = out.getByRole("button", { name: "選択した仕訳と照合する" });
		const filter = out.getByLabel("伝票ID・参照番号で絞り込み");
		await filter.fill("ref-a");
		await choose(/LEFT/).press("Space");
		await filter.fill("REF-B");
		assert.equal(await choose(/LEFT/).isChecked(), true);
		assert.equal(await choose(/RIGHT/).isVisible(), true);
		await command(b, "POST 2026-10-31 CHECK expense 7");
		await a
			.locator("#company-store")
			.filter({ hasText: /別タブ/ })
			.waitFor();
		assert.equal(await choose(/LEFT/).isChecked(), true);
		assert.equal(await filter.inputValue(), "REF-B");
		await accept.press("Enter");
		await out.getByRole("button", { name: "この照合を取り消す" }).waitFor();
		const original = (
			await out.getByRole("heading", { name: /照合伝票 / }).innerText()
		)
			.split(" ")
			.at(-1);
		await command(a, "F1520 2026-11-01 BANK-B");
		await out
			.getByRole("button", { name: "この照合を取り消す" })
			.press("Enter");
		await choose(/RIGHT/).waitFor();
		await choose(/RIGHT/).press("Space");
		await accept.press("Enter");
		await out.getByRole("button", { name: "この照合を取り消す" }).waitFor();
		const corrected = (
			await out.getByRole("heading", { name: /照合伝票 / }).innerText()
		)
			.split(" ")
			.at(-1);
		assert.notEqual(corrected, original);
		await command(b, "F1520 2026-11-01 NET");
		await out.getByLabel("銀行明細", { exact: true }).selectOption("NET");
		await choose(/PAY/).press("Space");
		assert.match(await out.innerText(), /差額（銀行−選択） -300円/);
		assert.equal(await accept.isEnabled(), false);
		await choose(/FEE/).press("Space");
		assert.match(await out.innerText(), /選択 2件.*29,700円.* 0円/);
		await accept.press("Enter");
		await out
			.locator("button")
			.filter({ hasText: "この照合を取り消す" })
			.waitFor();
		await b.getByRole("button", { name: "この照合を取り消す" }).waitFor();
		await a.reload();
		await out.getByRole("button", { name: "この照合を取り消す" }).waitFor();
		assert.equal(
			await out.getByLabel("銀行明細", { exact: true }).inputValue(),
			"NET",
		);
		assert.match(await out.innerText(), /PAY/);
		assert.match(await out.innerText(), /FEE/);
		assert.ok(
			await out.evaluate(
				(el) =>
					el.scrollWidth <= el.clientWidth &&
					document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await command(a, "BANK 2026-10-31");
		const line = out
			.getByRole("row")
			.filter({ has: a.getByRole("cell", { name: "BANK-B", exact: true }) });
		assert.equal(await line.locator("td").last().innerText(), original);
		await command(a, "BANK 2026-11-01");
		assert.equal(await line.locator("td").last().innerText(), corrected);
		await command(a, "COMPANY H001");
		await command(a, "F1520 2026-11-01 NET");
		assert.match(await out.innerText(), /明細 NET はありません/);
		assert.equal(await out.getByRole("checkbox").count(), 0);
		console.log(
			"At 320px, multi-selection, keyboard controls, signed split receipt, same-amount correction, independent companies, live tabs, key-date history and restored worklist passed.",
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
