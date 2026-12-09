const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");

async function main() {
	const browser = await launchBrowser();
	const host = process.env.ACADEMY_URL ? null : await serve();
	try {
		const url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" + host.address().port + "/erp-lab/play/academy.html";
		for (const seed of [0, 1]) {
			const p = await browser.newPage({
				viewport: { width: 320, height: 740 },
				hasTouch: true,
			});
			const errors = [];
			p.on("pageerror", (e) => errors.push(e.message));
			await p.goto(url);
			const cmd = p.getByRole("combobox", { name: "取引コード", exact: true });
			await cmd.waitFor();
			await p.evaluate((seed) => {
				const key = "erp-lab-academy-2";
				const handbook = JSON.parse(localStorage.getItem(key));
				handbook.seed = seed;
				localStorage.setItem(key, JSON.stringify(handbook));
			}, seed);
			await p.reload();
			async function run(value) {
				await cmd.fill(value);
				await cmd.press("Enter");
				await p.locator('#company-shell[aria-busy="false"]').waitFor();
			}
			await run("/nSM37 FI_CLOSE");
			const panel = p.locator("#company-output");
			const rows = panel.locator(".job-monitor details");
			const filter = panel.getByRole("searchbox");
			const status = panel.locator(".job-monitor").getByRole("combobox");
			assert.equal(await rows.count(), 2);
			await rows.last().locator("summary").focus();
			await p.keyboard.press("Enter");
			assert.match(await rows.last().innerText(), /DOC-62/);
			assert.doesNotMatch(await rows.last().innerText(), /DOC-75|DOC-91/);
			await status.selectOption("Canceled");
			assert.equal(await rows.count(), 1);
			const title = rows.locator("summary");
			await title.tap();
			assert.match(
				await rows.innerText(),
				seed ? /A\s+Step 01[\s\S]+DOC-91/ : /A\s+Step 02[\s\S]+DOC-75/,
			);
			assert.doesNotMatch(await rows.innerText(), /DOC-62/);
			assert.ok(
				await p.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
			await filter.fill("MM_BATCH");
			assert.match(await panel.innerText(), /該当する実行はありません/);
			await status.selectOption("");
			assert.match(await rows.innerText(), /MM_PRINT/);
			await filter.fill("2026-07-31 BATCH_FI");
			assert.equal(await rows.count(), 2);
			await filter.fill("00221001");
			assert.equal(await rows.count(), 1);
			assert.match(await rows.innerText(), /Finished/);
			await panel
				.getByRole("link", { name: "ジョブログ", exact: true })
				.click();
			await p
				.locator("#term-content h3")
				.filter({ hasText: "job log" })
				.waitFor();
			await p.keyboard.press("Escape");
			await run("ST22");
			assert.match(await panel.innerText(), /DIALOG_A/);
			assert.equal(
				(await panel.innerText()).includes("ZFI_RENDER"),
				seed === 0,
			);
			assert.doesNotMatch(await panel.innerText(), /該当ダンプなし/);
			assert.deepEqual(errors, []);
			await p.close();
		}
		console.log(
			"Both QAS incidents passed at 320px: name/number/status filtering, isolated run logs, keyboard, touch, glossary and ST22.",
		);
	} finally {
		await browser.close();
		host?.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
