const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");

async function command(page, text) {
	const field = page.locator("#company-code");
	await field.fill(text);
	await field.press("Enter");
	await page.locator('#company-shell[aria-busy="false"]').waitFor();
	return page.locator("#company-message").innerText();
}
async function documents(page) {
	await command(page, "SELECT LAB_ID FROM BKPF ORDER BY LAB_ID");
	return page.locator("#company-output tbody td").allTextContents();
}
async function main() {
	const browser = await launchBrowser();
	const server = process.env.ACADEMY_URL ? null : await serve();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const context = await browser.newContext();
		// Keep the old snapshots unchanged even after a new transaction commits.
		// A second tab must get new postings from IndexedDB under this condition.
		await context.addInitScript(() => {
			const write = Storage.prototype.setItem;
			Storage.prototype.setItem = function (key, value) {
				if (window.blockCompanyMirror && key.startsWith("erp-lab-company-"))
					throw new DOMException("Web Storage is full", "QuotaExceededError");
				return write.call(this, key, value);
			};
			window.blockCompanyMirror = true;
		});
		const a = await context.newPage();
		await a.route("**/journal-fixture", (route) =>
			route.fulfill({
				contentType: "text/html",
				body: "<title>Legacy company books</title>",
			}),
		);
		await a.goto(new URL("journal-fixture", url).href);
		await a.evaluate(() => {
			window.blockCompanyMirror = false;
			sessionStorage.setItem(
				"erp-lab-practice-free",
				JSON.stringify({ events: ["2026-07-10 LEGACY-L expense 11"] }),
			);
			localStorage.setItem(
				"erp-lab-company-H001-v1",
				JSON.stringify(["2026-07-10 LEGACY-H expense 12"]),
			);
		});
		await a.goto(url);
		await a.locator("#company-code").waitFor();
		assert.deepEqual(await documents(a), ["CAPITAL", "LEGACY-L"]);
		const b = await context.newPage();
		await b.goto(url);
		await b.locator("#company-code").waitFor();
		assert.deepEqual(await documents(b), ["CAPITAL", "LEGACY-L"]);
		for (let i = 0; i < 3; i++) {
			const messages = await Promise.all([
				command(a, "POST 2026-07-31 A" + i + " expense 23"),
				command(b, "POST 2026-07-31 B" + i + " expense 24"),
			]);
			for (const message of messages) assert.match(message, /登録しました/);
		}
		const duplicate = await Promise.all(
			[a, b].map((page) => command(page, "POST 2026-07-31 BOTH expense 20")),
		);
		assert.equal(
			duplicate.filter((message) => /登録しました/.test(message)).length,
			1,
		);
		assert.equal(
			duplicate.filter((message) => /登録済み/.test(message)).length,
			1,
		);
		const expected = [
			"A0",
			"A1",
			"A2",
			"B0",
			"B1",
			"B2",
			"BOTH",
			"CAPITAL",
			"LEGACY-L",
		];
		assert.deepEqual(await documents(a), expected);
		assert.deepEqual(await documents(b), expected);
		await a.evaluate(() => {
			const put = IDBObjectStore.prototype.put;
			IDBObjectStore.prototype.put = function (...args) {
				if (this.name === "companies") {
					IDBObjectStore.prototype.put = put;
					throw new DOMException(
						"会社帳簿のテスト用容量制限",
						"QuotaExceededError",
					);
				}
				return put.apply(this, args);
			};
		});
		assert.match(
			await command(a, "POST 2026-07-31 RETRY expense 25"),
			/テスト用容量制限/,
		);
		assert.deepEqual(await documents(a), expected);
		assert.deepEqual(await documents(b), expected);
		assert.match(
			await command(b, "POST 2026-07-31 RETRY expense 25"),
			/登録しました/,
		);
		await a.close();
		await b.close();
		const reopened = await context.newPage();
		await reopened.goto(url);
		await reopened.locator("#company-code").waitFor();
		assert.deepEqual(await documents(reopened), [...expected, "RETRY"]);
		await command(reopened, "COMPANY H001");
		assert.deepEqual(await documents(reopened), ["CAPITAL", "LEGACY-H"]);
		// An older open page can still post after migration. Import a valid late
		// row, then retain both books if its next row reuses an existing ID.
		await reopened.evaluate(() => {
			window.blockCompanyMirror = false;
			localStorage.setItem(
				"erp-lab-company-H001-v1",
				JSON.stringify([
					"2026-07-10 LEGACY-H expense 12",
					"2026-07-31 LATE expense 19",
				]),
			);
		});
		assert.deepEqual(await documents(reopened), [
			"CAPITAL",
			"LATE",
			"LEGACY-H",
		]);
		assert.match(
			await command(reopened, "POST 2026-07-31 HNEW expense 20"),
			/登録しました/,
		);
		const divergent = JSON.stringify([
			"2026-07-10 LEGACY-H expense 12",
			"2026-07-31 LATE expense 19",
			"2026-07-31 HNEW expense 21",
		]);
		await reopened.evaluate(
			(raw) => localStorage.setItem("erp-lab-company-H001-v1", raw),
			divergent,
		);
		assert.deepEqual(await documents(reopened), [
			"CAPITAL",
			"HNEW",
			"LATE",
			"LEGACY-H",
		]);
		const warning = reopened.locator("#company-legacy");
		assert.match(await warning.innerText(), /H001.*旧版の伝票を統合できません/);
		const file = reopened.waitForEvent("download");
		await warning.getByRole("button").press("Enter");
		const saved = await file;
		assert.equal(saved.suggestedFilename(), "erp-H001-legacy.json");
		assert.equal(
			await require("node:fs/promises").readFile(await saved.path(), "utf8"),
			divergent,
		);
		assert.match(
			await command(reopened, "POST 2026-07-31 AFTER expense 13"),
			/登録しました/,
		);
		assert.equal(
			await reopened.evaluate(() =>
				localStorage.getItem("erp-lab-company-H001-v1"),
			),
			divergent,
		);
		await reopened.reload();
		await reopened.locator("#company-code").waitFor();
		assert.deepEqual(await documents(reopened), [
			"AFTER",
			"CAPITAL",
			"HNEW",
			"LATE",
			"LEGACY-H",
		]);
		await command(reopened, "COMPANY L001");
		assert.equal(await warning.isVisible(), false);
		assert.deepEqual(await documents(reopened), [...expected, "RETRY"]);
		await context.close();
		console.log(
			"Legacy company and session data imported. With unavailable mirrors, concurrent postings, duplicate suppression, transaction rollback, retry and reopening both company books passed. A conflicting old snapshot remained downloadable alongside the committed book.",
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
