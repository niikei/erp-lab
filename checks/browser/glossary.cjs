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
				viewport: { width: 320, height: 704 },
				hasTouch: true,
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
		const external = definition.getByRole("link", {
			name: "辞典全体でこの項目を開く ↗",
		});
		const duplicate = definition
			.locator("details")
			.filter({ hasText: "応答が途切れた請求の二重計上を防ぐ" });
		await duplicate.locator("summary").press("Enter");
		assert.match(await duplicate.innerText(), /F5 117/);
		assert.match(
			await duplicate.locator("p[lang=en]").first().innerText(),
			/document has already been entered/i,
		);
		assert.ok(
			(
				await duplicate
					.getByRole("link", { name: "SAP の出典 ↗" })
					.getAttribute("href")
			).endsWith("/3135711"),
		);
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
		assert.equal(await results.inputValue(), "");
		assert.equal(await definition.innerText(), "");
		await q.press("ArrowDown");
		assert.ok(await results.inputValue());
		for (const query of ["document type", "伝票タイプ", "でんぴょうたいぷ"]) {
			await q.fill(query);
			assert.equal(await results.inputValue(), "journal-entry-type");
		}
		for (const [needle, key, code] of [
			["ｆ５１１７", "duplicate-invoice", "F5 117"],
			["F5  903", "period-queue", "F5 903"],
			["M8147", "missing-account", "M8 147"],
			[
				"No valid payment method found",
				"payment-exception",
				"F0770 exception 006",
			],
		]) {
			await q.fill(needle);
			assert.equal(await results.inputValue(), "dialogue-" + key);
			assert.ok((await definition.innerText()).includes(code));
			assert.equal(
				await definition.getByRole("link", { name: "SAP の出典 ↗" }).count(),
				1,
			);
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
		const choices = form.getByRole("combobox", {
			name: "Document Type の候補",
		});
		await choices.press("F1");
		assert.equal(
			await definition.locator("h3").innerText(),
			"journal entry type",
		);
		await dialog.press("Escape");
		assert.ok(await choices.evaluate((e) => e === document.activeElement));
		await page.goto(url);
		const command = page.locator("#company-code");
		const corpus = await page
			.locator("#catalog")
			.evaluate((c) => JSON.parse(c.textContent));
		for (const lesson of corpus.dictionary.practice)
			assert.equal(
				await page.locator('[data-track="' + lesson.station + '"]').count(),
				1,
				lesson.station,
			);
		await command.fill("/nＭＲ１１ＳＨＯＷ MAINT-104");
		await command.press("F1");
		await definition
			.getByRole("heading", {
				name: "Display/Cancel Account Maintenance Document",
			})
			.waitFor();
		await definition.locator(".term-related summary").press("Enter");
		await definition
			.getByRole("link", {
				name: "納品と請求が済んだはずの発注に GR/IR 残がある",
			})
			.press("Enter");
		await definition.getByRole("heading", { name: "確認する証憑" }).waitFor();
		await definition.locator(".term-related summary").press("Enter");
		await definition
			.getByRole("link", { name: "勘定整備伝票", exact: true })
			.press("Enter");
		await definition
			.getByRole("heading", { name: "account maintenance document" })
			.waitFor();
		await definition.locator(".term-reading summary").press("Enter");
		await definition
			.locator(".term-reading pre")
			.filter({ hasText: "account maintenance document" })
			.waitFor();
		await definition
			.locator(".term-reading mark")
			.filter({ hasText: "account maintenance document 勘定整備伝票" })
			.waitFor();
		await definition
			.getByRole("button", { name: "前の項目に戻る" })
			.press("Enter");
		await definition
			.getByRole("heading", { name: "GR/IR has an unexplained balance" })
			.waitFor();
		assert.equal(
			await definition
				.getByRole("link", { name: "勘定整備伝票", exact: true })
				.evaluate((a) => document.activeElement === a),
			true,
		);
		await definition
			.getByRole("button", { name: "前の項目に戻る" })
			.press("Enter");
		await definition
			.getByRole("heading", {
				name: "Display/Cancel Account Maintenance Document",
			})
			.waitFor();
		await definition
			.getByText("この項目を演習する", { exact: true })
			.press("Enter");
		const launchExercise = page.waitForEvent("popup");
		await definition
			.getByRole("link", { name: /MR11 と MR11SHOW で発注別/ })
			.press("Enter");
		const training = await launchExercise;
		await training
			.locator("#screen")
			.getByText("GR-A　WHEEL", { exact: true })
			.waitFor();
		assert.equal(
			new URL(training.url()).searchParams.get("station"),
			"grir-desk",
		);
		await training.close();
		await dialog.press("Escape");
		assert.equal(await command.inputValue(), "/nＭＲ１１ＳＨＯＷ MAINT-104");
		assert.equal(
			await command.evaluate((el) => document.activeElement === el),
			true,
		);
		await page.locator("#term-search").press("Enter");
		await q.fill("Both orders have JPY 12,800 outstanding");
		assert.equal(await results.inputValue(), "dialogue-which-grir-order");
		await q.fill("未請求");
		assert.equal(
			await results.locator('option[value="case-grir-balance"]').count(),
			1,
		);
		await q.fill("ＭＲ１１ＳＨＯＷ");
		assert.equal(await results.inputValue(), "app-mr11show");
		await dialog.press("Escape");

		await command.fill("F3266A 2026-11-01");
		await command.press("Enter");
		const start = page.getByLabel("有効開始日", { exact: true });
		await start.fill("2026-11-0");
		await page.getByRole("link", { name: "有効開始日", exact: true }).tap();
		assert.equal(await definition.locator("h3").innerText(), "validity period");
		const months = definition
			.locator("details")
			.filter({ hasText: "月末の振替案にどの契約を使うか" });
		await months.locator("summary").tap();
		assert.match(await months.innerText(), /OCT-26/);
		assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth));
		await page.locator("#term-close").tap();
		assert.equal(await start.inputValue(), "2026-11-0");
		assert.ok(await start.evaluate((e) => e === document.activeElement));
		const targetBalance = page.getByLabel("子口座の目標残高（円）");
		await targetBalance.press("F1");
		assert.equal(await definition.locator("h3").innerText(), "target balance");
		await dialog.press("Escape");
		assert.ok(
			await targetBalance.evaluate((e) => e === document.activeElement),
		);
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
			"Context F1, all four article types, bilingual messages, textbook pages, a separate GR/IR exercise tab, nested back navigation and restoration of the original entry at 320px passed.",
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
