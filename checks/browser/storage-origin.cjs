const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { launchBrowser } = require("./public.cjs");
const { play } = require("./night-desk.cjs");
const { observeKeyboardAudio } = require("./keyboard.cjs");
async function main() {
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage();
		await page.addInitScript(() => {
			window.storageTouches = [];
			const open = IDBFactory.prototype.open;
			IDBFactory.prototype.open = function (...args) {
				window.storageTouches.push("indexedDB.open");
				return open.apply(this, args);
			};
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
		const publicUrl =
			process.env.ACADEMY_URL ||
			"https://niikei.github.io/erp-lab/play/academy.html";
		const owner = await browser.newContext();
		const visitor = await browser.newContext();
		const [writer, reader] = await Promise.all([
			owner.newPage(),
			visitor.newPage(),
		]);
		for (const client of [writer, reader]) {
			if (!process.env.ACADEMY_URL)
				await client.route(publicUrl, (route) =>
					route.fulfill({
						contentType: "text/html; charset=utf-8",
						body: html,
					}),
				);
			await client.goto(publicUrl);
			await client.locator("#company-code").waitFor();
		}
		const integrity = await writer.evaluate(() => ({
			policy: document.querySelector(
				'meta[http-equiv="Content-Security-Policy"]',
			).content,
			script: document.querySelector('script[type="module"]').textContent,
			style: document.querySelector("style").textContent,
		}));
		const directives = Object.fromEntries(
			integrity.policy.split(";").map((line) => {
				const [key, ...values] = line.trim().split(/\s+/);
				return [key, values];
			}),
		);
		const hash = (content) =>
			"'sha256-" + createHash("sha256").update(content).digest("base64") + "'";
		assert.deepEqual(
			directives["script-src"].sort(),
			[hash(integrity.script), "'wasm-unsafe-eval'"].sort(),
		);
		assert.deepEqual(directives["style-src"], [hash(integrity.style)]);
		assert.deepEqual(directives["connect-src"], ["'none'"]);
		const requests = [];
		writer.on("request", (request) => requests.push(request.url()));
		const entry = writer.locator("#company-code");
		await entry.fill("POST 2026-07-31 LOCAL-ONLY expense 200");
		await entry.press("Enter");
		await writer
			.locator("#company-message")
			.filter({ hasText: /登録しました/ })
			.waitFor();
		await entry.fill("FB03");
		await entry.press("Enter");
		await writer
			.locator("#company-output")
			.getByText("LOCAL-ONLY", { exact: true })
			.first()
			.waitFor();
		await reader.locator("#company-code").fill("FB03");
		await reader.locator("#company-code").press("Enter");
		await reader.locator("#company-output tbody tr").first().waitFor();
		assert.doesNotMatch(
			await reader.locator("#company-output").innerText(),
			/LOCAL-ONLY/,
		);
		assert.deepEqual(requests, []);
		await owner.close();
		await visitor.close();
		await page.route("https://shared.example.test/**", (route) =>
			route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
		);
		await page.goto("https://shared.example.test/play/academy.html");
		const sound = page.locator("#sound-toggle");
		await sound.press("Enter");
		await page.locator("#sound-volume").press("ArrowLeft");
		assert.equal(await sound.getAttribute("aria-pressed"), "false");
		assert.equal(await page.locator("#sound-level").innerText(), "30%");
		const cmd = page.locator("#company-code");
		await cmd.fill("POST 2026-07-31 PAPER expense 200");
		await cmd.press("Enter");
		await page
			.locator("#company-message")
			.filter({ hasText: /登録しました/ })
			.waitFor();
		assert.match(await page.locator("#company-store").innerText(), /メモリ/);
		await cmd.fill("SE09");
		await cmd.press("Enter");
		await page.getByLabel("依頼の説明").fill("SHARED-TEMP");
		await page
			.getByRole("button", { name: "依頼を作成", exact: true })
			.press("Enter");
		await page
			.locator(".transport-desk [role=status]")
			.filter({ hasText: "DEVK910000" })
			.waitFor();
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
		assert.equal(await sound.getAttribute("aria-pressed"), "true");
		assert.equal(await page.locator("#sound-level").innerText(), "35%");
		await cmd.fill("FB03");
		await cmd.press("Enter");
		assert.doesNotMatch(
			await page.locator("#company-output").innerText(),
			/PAPER/,
		);
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		await cmd.fill("F3266A 2026-11-01");
		await cmd.press("Enter");
		const register = page.locator(".pool-register");
		await register.getByLabel("契約参照").fill("TAB-ONLY");
		await register.getByRole("button", { name: "契約を登録" }).press("Enter");
		await register.getByText("TAB-ONLY の契約条件を記録しました。").waitFor();
		await register
			.getByRole("button", { name: "同じ基準日の振替案を開く" })
			.press("Enter");
		await page
			.locator(".proposal-result")
			.getByText(/登録条件を適用.*TAB-ONLY/)
			.waitFor();
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		await page.getByRole("button", { name: /この案から手入力/ }).press("Enter");
		const transfers = page.locator(".transfer-requests");
		await transfers.getByLabel("指図参照").fill("TAB-REQUEST");
		await transfers
			.getByRole("button", { name: "支払依頼を登録" })
			.press("Enter");
		await transfers
			.getByRole("heading", { name: "支払依頼 PR-000001" })
			.waitFor();
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		await page.reload();
		await cmd.fill("F3266A 2026-11-01");
		await cmd.press("Enter");
		await register.getByText("変更履歴　0件").waitFor({ state: "attached" });
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		await cmd.fill("F0691");
		await cmd.press("Enter");
		await transfers.getByText("登録済みの依頼　0件").waitFor();
		await cmd.fill("ZFI_AUTH MIKA FB03 H001");
		await cmd.press("Enter");
		await page
			.locator(".qas-desk")
			.getByRole("heading", { name: /002.*MIKA.*H001/ })
			.waitFor();
		await cmd.fill("SU53 MIKA");
		await cmd.press("Enter");
		await page.locator(".qas-desk").getByText("BUKRS=H001　ACTVT=03").waitFor();
		await page.reload();
		await cmd.fill("SU53 MIKA");
		await cmd.press("Enter");
		await page
			.locator(".qas-desk")
			.getByRole("heading", { name: /001.*MIKA.*L001/ })
			.waitFor();
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		const night = "https://shared.example.test/night-desk/index.html";
		const nightHtml = await fs.readFile(
			path.resolve(__dirname, "../../target/reading/night-desk/index.html"),
			"utf8",
		);
		await page.route(night + "*", (route) =>
			route.fulfill({
				contentType: "text/html; charset=utf-8",
				body: nightHtml,
			}),
		);
		await observeKeyboardAudio(page.context());
		await page.emulateMedia({ reducedMotion: "reduce" });
		await play(page, night, 42, true, false);
		await page.locator("#sound-toggle").press("Enter");
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		await page.reload();
		assert.equal(await page.locator("#best").textContent(), "");
		assert.equal(
			await page.locator("#sound-toggle").getAttribute("aria-pressed"),
			"true",
		);
		assert.deepEqual(await page.evaluate(() => window.storageTouches), []);
		console.log(
			"Static asset hashes and network-free posting in separate browser profiles passed. Shared-origin normal work, guide and course ran without opening IndexedDB or reading or writing Web Storage; records stayed in memory.",
		);
	} finally {
		await browser.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
