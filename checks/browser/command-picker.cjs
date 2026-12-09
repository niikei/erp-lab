const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const browser = await launchBrowser(),
		server = process.env.ACADEMY_URL ? null : await serve();
	try {
		const url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		const p = await browser.newPage({
			viewport: { width: 320, height: 740 },
			hasTouch: true,
		});
		const errors = [];
		p.on("pageerror", (e) => errors.push(e.message));
		await p.goto(url);
		const field = p.getByRole("combobox", { name: "取引コード", exact: true }),
			list = p.getByRole("listbox", { name: "取引の候補" }),
			panel = p.locator("#company-tool"),
			count = p.locator("#command-count");
		const toggle = p.locator("#command-toggle");
		await toggle.tap();
		const registry = await p.locator("#company-list button").allTextContents();
		assert.deepEqual(
			(
				await list
					.getByRole("option")
					.evaluateAll((rows) => rows.map((el) => el.dataset.code))
			).sort(),
			registry.sort(),
		);
		await field.press("Escape");
		await field.fill("銀行照合");
		await field.press("ArrowDown");
		assert.equal(
			await field.getAttribute("aria-activedescendant"),
			"command-option-BANK",
		);
		await field.press("ArrowDown");
		assert.equal(
			await field.getAttribute("aria-activedescendant"),
			"command-option-F1520",
		);
		await field.press("Enter");
		await panel.getByRole("heading", { name: /F1520/ }).waitFor();
		await field.press("F4");
		await list.waitFor();
		assert.match(
			await list.getByRole("option").first().innerText(),
			/F1520[\s\S]*最近/,
		);
		await field.press("Escape");
		assert.match(await panel.innerText(), /F1520/);
		await field.fill("ｃａｓｈ　ｐｏｏｌｉｎｇ");
		await list.getByRole("option", { name: /POOL.*教材コマンド/ }).tap();
		await panel.getByRole("heading", { name: /POOL/ }).waitFor();
		await field.fill("Display/Cancel Account Maintenance Document");
		await field.press("Enter");
		await panel.getByRole("heading", { name: /MR11SHOW/ }).waitFor();
		await field.fill("display document");
		await field.press("Enter");
		await panel.getByRole("heading", { name: /FB03/ }).waitFor();
		await field.fill("/nSE16H ACDOCA RACCT=1000");
		await field.press("Enter");
		await panel
			.getByRole("cell", { name: "1000", exact: true })
			.first()
			.waitFor();
		await field.press("F4");
		const last = await list.getByRole("option").allInnerTexts();
		assert.match(last[0], /SE16H[\s\S]*最近/);
		assert.match(last[1], /FB03[\s\S]*最近/);
		assert.ok(last.every((s) => !s.includes("RACCT=1000")));
		await field.press("Escape");
		await field.fill("営業外未定義XYZ");
		await count.filter({ hasText: "該当する取引はありません" }).waitFor();
		await field.press("F1");
		await p
			.locator("#term-content")
			.getByText("transaction code", { exact: true })
			.first()
			.waitFor();
		await p.keyboard.press("Escape");
		assert.equal(await field.inputValue(), "営業外未定義XYZ");
		assert.ok(await field.evaluate((el) => el === document.activeElement));
		await field.fill("");
		if (browser.browserType().name() === "chromium") {
			const ime = await p.context().newCDPSession(p);
			await ime.send("Input.imeSetComposition", {
				text: "ぎんこう",
				selectionStart: 4,
				selectionEnd: 4,
			});
			assert.equal(await list.isVisible(), false);
			await ime.send("Input.insertText", { text: "銀行" });
			await ime.detach();
		} else {
			// Playwright's Firefox fill() commits its own composition. Keep the
			// preedit and commit separate when checking the form's Enter guard.
			await field.dispatchEvent("compositionstart");
			await field.evaluate((el) => {
				el.value = "銀行";
				el.dispatchEvent(
					new InputEvent("input", {
						bubbles: true,
						isComposing: true,
						data: "銀行",
					}),
				);
			});
			await field.press("Enter");
			assert.equal(await list.isVisible(), false);
			await field.dispatchEvent("compositionend");
		}
		assert.match(await panel.innerText(), /SE16H/);
		await list.waitFor();
		await field.fill("SM37");
		await list.getByRole("option", { name: /SM37.*T-code/ }).tap();
		await panel.getByRole("heading", { name: /SM37/ }).waitFor();
		await field.fill("POST 2026-10-31 PROOF expense 17");
		await field.press("Enter");
		await p
			.locator("#company-message")
			.filter({ hasText: /登録しました.*PROOF/ })
			.waitFor();
		await field.fill("ＦＢ０３");
		await field.press("Enter");
		await panel.getByRole("heading", { name: /FB03/ }).waitFor();
		await p.locator('#company-shell[aria-busy="false"]').waitFor();
		await panel.getByRole("cell", { name: "PROOF", exact: true }).waitFor();
		await toggle.tap();
		assert.ok(
			await list.evaluate((el) => {
				const r = el.getBoundingClientRect();
				return (
					r.left >= 0 &&
					r.right <= innerWidth &&
					document.documentElement.scrollWidth <= innerWidth
				);
			}),
		);
		await p.locator("#company-day").focus();
		assert.equal(await field.getAttribute("aria-expanded"), "false");
		for (const code of [
			"SM50",
			"F1240",
			"SE16H",
			"F-28",
			"MIRO",
			"F.01",
			"ST22",
			"F5399",
		]) {
			await p.goto(
				url +
					"?company=H001&tcode=" +
					encodeURIComponent("/n" + code.toLowerCase()),
			);
			await panel
				.locator("h2")
				.filter({ hasText: code + "　" })
				.waitFor();
			assert.equal(await p.locator("#company-select").inputValue(), "H001");
		}
		await p.goto(url + "?tcode=FB01");
		await p.locator("#workbench .workspace-grid").waitFor();
		assert.equal(await p.locator("#wb-title").innerText(), "一般仕訳　FB01");
		const downloads = [];
		p.on("download", (d) => downloads.push(d));
		await p.goto(url + "?tcode=EXPORT");
		await p.locator("#workbench .workspace-grid").waitFor();
		assert.equal(downloads.length, 0);
		assert.deepEqual(errors, []);
		console.log(
			"Executable catalog, bilingual and full-width searches, recent codes without arguments, direct FI and BASIS commands, F1 and IME composition, touch and keyboard at 320px passed.",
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
