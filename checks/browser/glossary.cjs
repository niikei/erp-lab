const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const page = await browser.newPage({
				viewport: { width: 375, height: 812 },
			}),
			errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.goto(url + "?mode=guide");
		const gate = page.getByRole("button", { name: "Open the page" });
		if (await gate.isVisible()) await gate.click();
		const dialog = page.locator("#term-dialog"),
			definition = page.locator("#term-content"),
			form = page.locator("#wb-form");
		const reference = form.locator("[name=reference]"),
			type = form.locator("[name=type]");
		await reference.fill("BK-7");
		await type.fill("S");
		const typeLink = form.getByRole("link", {
			name: "伝票タイプ",
			exact: true,
		});
		await typeLink.press("Enter");
		assert.match(await definition.innerText(), /journal entry type/);
		assert.match(await definition.innerText(), /document type/i);
		assert.match(await definition.innerText(), /伝票タイプ SA/);
		const external = definition.getByRole("link");
		assert.ok(
			(await external.getAttribute("href")).endsWith(
				"/erp-lab/#glossary-journal-entry-type",
			),
		);
		await dialog.press("Escape");
		await dialog.waitFor({ state: "hidden" });
		assert.equal(
			await type.evaluate((e) => e === document.activeElement),
			true,
		);
		assert.equal(await type.inputValue(), "S");
		assert.equal(await reference.inputValue(), "BK-7");
		await reference.focus();
		await reference.press("F1");
		assert.match(await definition.innerText(), /BK-731/);
		await page.locator("#term-close").press("Enter");
		assert.equal(
			await reference.evaluate((e) => e === document.activeElement),
			true,
		);
		await page.locator("#term-search").press("Enter");
		const q = page.locator("#term-query"),
			results = page.locator("#term-results");
		for (const query of ["document type", "伝票タイプ", "でんぴょうたいぷ"]) {
			await q.fill(query);
			assert.equal(await results.inputValue(), "journal-entry-type");
		}
		await q.fill("該当しない語xyza");
		assert.match(await definition.innerText(), /ありません/);
		await q.fill("XBLNR");
		assert.equal(await results.inputValue(), "reference-document-number");
		await q.fill("G/L account");
		await q.press("ArrowDown");
		assert.ok(await results.evaluate((e) => e === document.activeElement));
		assert.ok(
			await dialog.evaluate(
				(d) =>
					d.clientWidth >= d.scrollWidth &&
					d.getBoundingClientRect().width <= innerWidth,
			),
		);
		await dialog.press("Escape");
		await page.locator("#wb-home").press("Enter");
		await page.goto(url + "?station=fb01");
		await page.locator("#cmd").fill("FB01");
		await page.locator("#cmd").press("Enter");
		await page.locator("#buttons button").first().press("Enter");
		const brief = page
			.locator("#ticket")
			.getByRole("link", { name: "伝票タイプ", exact: true });
		await brief.press("Enter");
		assert.match(await definition.innerText(), /journal entry type/);
		await dialog.press("Escape");
		assert.ok(await page.locator("#station").isVisible());
		assert.ok(await brief.evaluate((e) => e === document.activeElement));
		const fields = page.locator("#voucher-editor");
		for (const [label, key] of [
			["会社コード", "company-code"],
			["伝票タイプ", "journal-entry-type"],
			["証憑の日付", "journal-entry-date"],
			["元帳に記帳する日", "posting-date"],
			["伝票通貨", "transaction-currency"],
			["元の証憑の参照番号", "reference-document-number"],
		]) {
			const a = fields.getByRole("link", { name: label, exact: true });
			assert.ok((await a.getAttribute("href")).endsWith("#glossary-" + key));
		}
		if (process.env.ACADEMY_URL) {
			await brief.press("Enter");
			const pending = page.waitForEvent("popup");
			await external.click();
			const popup = await pending;
			await popup.waitForLoadState();
			const gate = popup.getByRole("button", { name: "Open the page" });
			if (await gate.isVisible()) await gate.click();
			assert.equal(
				await popup.locator("#detail h2").innerText(),
				"journal entry type",
			);
			await popup.close();
		}
		assert.deepEqual(errors, []);
		console.log(
			"Field and ticket links, aliases, kana search, keyboard return to unfinished input, mobile dialog and exact dictionary destination passed.",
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
