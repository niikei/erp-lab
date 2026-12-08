const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { launchBrowser, serve } = require("./public.cjs");
async function command(page, input) {
	const cmd = page.locator("#company-code");
	await cmd.fill(input);
	await cmd.press("Enter");
	await page.locator('#company-shell[aria-busy="false"]').waitFor();
}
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
		const page = await context.newPage(),
			errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.goto(url);
		const output = page.locator("#company-output"),
			status = page.locator("#company-message");
		const preview = page.getByRole("button", { name: /内容を検査/ }),
			commit = page.getByRole("button", { name: "検査した明細を登録" });
		const xml = await fs.readFile(
			path.join(__dirname, "../../cases/treasury/sweep-L001.xml"),
			"utf8",
		);
		async function selectXml(source) {
			await page.getByLabel("架空の銀行明細 XML").setInputFiles({
				name: "test.xml",
				mimeType: "text/xml",
				buffer: Buffer.from(source),
			});
			assert.equal(await commit.isEnabled(), false);
		}
		await command(page, "BANK 2026-10-31");
		assert.match(await output.innerText(), /銀行期末残高\s+未確認/);
		await output
			.getByRole("button", { name: "日末の銀行明細を調べる" })
			.press("Enter");
		const days = page.getByLabel("期末日を選択");
		await days.waitFor();
		assert.equal(await days.locator("option").count(), 14);
		assert.match(await output.innerText(), /銀行残高は未確認/);
		await command(page, "POST 2026-10-31 S pool-lend H001 SW-31 80000");
		await command(page, "FF_5");
		await page.getByLabel("取込日（YYYY-MM-DD）").fill("2026-11-01");
		await selectXml(xml.replace("L001-JPY", "H001-JPY"));
		await preview.press("Enter");
		await status.filter({ hasText: /wrong bank account/ }).waitFor();
		await selectXml(xml.replace(">20000<", ">20100<"));
		await preview.press("Enter");
		await status.filter({ hasText: /closing balance/ }).waitFor();
		await selectXml(xml);
		await preview.press("Enter");
		await status.filter({ hasText: /検査完了.*1件/ }).waitFor();
		assert.match(
			await output.innerText(),
			/100,000円[\s\S]+20,000円[\s\S]+SW-31[\s\S]+-80,000円/,
		);
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		const other = await context.newPage();
		await other.goto(url);
		await command(other, "F1564 2026-11-01");
		assert.match(
			await other.locator("#company-output").innerText(),
			/ありません/,
		);
		await commit.press("Enter");
		await status.filter({ hasText: /銀行明細を登録しました/ }).waitFor();
		await other
			.locator("#company-output summary")
			.filter({ hasText: "L001-OCT31" })
			.waitFor();
		await page
			.getByRole("button", { name: "登録した明細表を開く" })
			.press("Enter");
		await output.getByText(/L001-OCT31/).waitFor();
		await output
			.getByRole("button", { name: "SW-31 の照合処理を開く" })
			.press("Enter");
		await page.locator("#bank-work-item").waitFor();
		assert.equal(
			await page.locator("#bank-work-item").inputValue(),
			"BS-2026-10-31-103.1",
		);
		assert.match(
			await output.innerText(),
			/経理記録日 2026-11-01.*銀行記帳日 2026-10-31/,
		);
		await command(page, "F1564 2026-10-31");
		assert.match(await output.innerText(), /ありません/);
		await command(page, "BANK 2026-11-01");
		assert.match(
			await output.innerText(),
			/銀行期末残高\s+20,000円\s+同日帳簿残高\s+20,000円\s+期末差額（銀行−帳簿）\s+0円/,
		);
		await command(page, "POST 2026-11-02 AFTER expense 400");
		await command(page, "BANK 2026-11-02");
		assert.match(
			await output.innerText(),
			/同日帳簿残高\s+20,000円\s+期末差額（銀行−帳簿）\s+0円/,
		);
		await command(
			page,
			"POST 2026-11-02 MATCH-S reconcile BS-2026-10-31-103.1 S",
		);
		await command(page, "BANK 2026-11-02");
		assert.equal(
			await output
				.locator("tr td:last-child")
				.filter({ hasText: /^MATCH-S$/ })
				.count(),
			2,
		);
		await command(page, "BANK 2026-11-01");
		assert.doesNotMatch(await output.innerText(), /MATCH-S|AFTER/);
		await command(page, "F1680");
		await selectXml(xml);
		await page.getByLabel("取込日（YYYY-MM-DD）").fill("2026-11-03");
		await preview.press("Enter");
		await status.filter({ hasText: /登録済み.*2026-11-01/ }).waitFor();
		assert.equal(await commit.isEnabled(), false);
		await command(page, "COMPANY H001");
		await command(other, "COMPANY H001");
		// Both users preview the same original with different receipt dates.
		for (const [client, day] of [
			[page, "2026-11-01"],
			[other, "2026-11-02"],
		]) {
			await command(client, "F1680");
			await client
				.getByRole("button", { name: /資金集中明細を使う/ })
				.press("Enter");
			await client.getByLabel("取込日（YYYY-MM-DD）").fill(day);
			await client.getByRole("button", { name: /内容を検査/ }).press("Enter");
			await client
				.locator("#company-message")
				.filter({ hasText: /検査完了/ })
				.waitFor();
		}
		await commit.press("Enter");
		await status.filter({ hasText: /登録しました/ }).waitFor();
		await other
			.getByRole("button", { name: "検査した明細を登録" })
			.press("Enter");
		await other
			.locator("#company-message")
			.filter({ hasText: /登録済み/ })
			.waitFor();
		await command(page, "F1564 2026-11-02");
		assert.equal(await output.locator("summary").count(), 1);
		assert.match(await output.innerText(), /取込日\s+2026-11-01/);
		await command(page, "POST 2026-11-01 H pool-borrow L001 SW-31 80000");
		await command(page, "BANK 2026-11-01");
		assert.match(
			await output.innerText(),
			/銀行期末残高\s+110,000円\s+同日帳簿残高\s+30,000円\s+期末差額（銀行−帳簿）\s+80,000円/,
		);
		await output
			.getByRole("button", { name: "日末の銀行明細を調べる" })
			.press("Enter");
		assert.equal(await days.inputValue(), "2026-10-31");
		assert.match(
			await output.innerText(),
			/80,000円[\s\S]*未照合明細\s+1 ／ 1 件/,
		);
		const later = output.locator(".monitor-postings");
		await later.locator("summary").first().press("Enter");
		const entry = later.locator('details[data-doc="H"]');
		await entry.locator("summary").press("Enter");
		await entry.getByRole("table").waitFor();
		assert.match(await later.innerText(), /80,000円.*帳簿残高 110,000円/);
		assert.match(await entry.innerText(), /会社\s+H001/);
		await command(other, "POST 2026-11-02 NEW-FEE expense 400");
		await page
			.locator("#company-store")
			.filter({ hasText: /別タブ/ })
			.waitFor();
		await entry.getByRole("table").waitFor();
		assert.equal(await days.inputValue(), "2026-10-31");
		assert.doesNotMatch(await later.innerText(), /NEW-FEE/);
		await command(page, "F6388 2026-11-02 2026-10-31");
		await later.locator("summary").first().press("Enter");
		assert.match(await later.innerText(), /79,600円.*帳簿残高 109,600円/);
		await days.selectOption("2026-11-01");
		assert.match(await output.innerText(), /銀行残高は未確認/);
		await days.selectOption("2026-10-31");
		await page.reload();
		await page
			.locator("#company-output")
			.getByText(/最終明細表 H001-OCT31/)
			.waitFor();
		await output.locator("details.statement-record summary").press("Enter");
		const reopen = output.getByRole("button", {
			name: "SW-31 の照合処理を開く",
		});
		await reopen.press("Enter");
		await page.locator("#bank-work-item").waitFor();
		assert.equal(
			await page.locator("#bank-work-item").inputValue(),
			"BS-2026-10-31-103.1",
		);
		await page
			.getByRole("button", { name: /10-31 の日末残高に戻る/ })
			.press("Enter");
		await reopen.waitFor();
		assert.equal(await days.inputValue(), "2026-10-31");
		assert.ok(await reopen.evaluate((el) => el === document.activeElement));
		await days.press("F1");
		await page.locator("#term-dialog[open]").waitFor();
		assert.match(
			await page.locator("#term-content").innerText(),
			/closing booked balance/i,
		);
		await page.keyboard.press("Escape");
		assert.equal(await days.inputValue(), "2026-10-31");
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		const pending = page.waitForEvent("download");
		await command(page, "EXPORT");
		const saved = await pending;
		require("node:child_process").execFileSync("python3", [
			"-c",
			"import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); assert c.execute('select account_id,opening,closing from bank_statements').fetchall()==[('H001-JPY',30000,110000)]; assert c.execute('select bank_ref,amount from bank_lines').fetchall()==[('SW-31',80000)]",
			await saved.path(),
		]);
		await command(page, "REPORT 2026-11-01 trial");
		assert.match(await output.innerText(), /110000/);
		assert.deepEqual(errors, []);
		console.log(
			"Validated company-specific camt.053 preview, import, duplicate delivery on different days, historical reports, matching and portable SQLite with keyboard controls at 320px.",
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
