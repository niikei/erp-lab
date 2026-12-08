const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { launchBrowser } = require("./public.cjs");
async function main() {
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage();
		await page.addInitScript(() => {
			window.storageTouches = [];
			for (const method of ["getItem", "setItem"]) {
				const original = Storage.prototype[method];
				Storage.prototype[method] = function (...args) {
					window.storageTouches.push(method);
					return original.apply(this, args);
				};
			}
		});
		const html = await fs.readFile(
			path.resolve(__dirname, "../../play/academy.html"),
			"utf8",
		);
		await page.route("https://shared.example.test/**", (route) =>
			route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
		);
		await page.goto("https://shared.example.test/play/academy.html");
		const cmd = page.locator("#company-code");
		await cmd.fill("POST 2026-07-31 PAPER expense 200");
		await cmd.press("Enter");
		await page
			.locator("#company-message")
			.filter({ hasText: /登録しました/ })
			.waitFor();
		assert.match(await page.locator("#company-store").innerText(), /メモリ/);
		await page.locator("#nav-guide").click();
		await page.locator("#wb-form-docDate").fill("2026-07-31");
		await page.locator("#wb-form-postingDate").fill("2026-07-31");
		await page.locator("#wb-form-reference").fill("BK-731");
		await page.locator("#wb-form form button").press("Enter");
		await page.locator("#nav-course").click();
		await page.locator("#resume").press("Enter");
		await page.locator("#cmd").fill("FB01");
		await page.locator("#cmd").press("Enter");
		await page.locator("#receipt-seal").waitFor();
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		assert.match(await page.locator("#storage").innerText(), /このタブ/);
		await page.goto("https://shared.example.test/play/academy.html");
		await cmd.fill("FB03");
		await cmd.press("Enter");
		assert.doesNotMatch(
			await page.locator("#company-output").innerText(),
			/PAPER/,
		);
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		console.log(
			"Shared-origin normal work, guide and course ran without reading or writing Web Storage; records stayed in memory.",
		);
	} finally {
		await browser.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
