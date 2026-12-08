const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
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
		const errors = [];
		context.on("page", (page) =>
			page.on("pageerror", (e) => errors.push(e.message)),
		);
		async function open() {
			const page = await context.newPage();
			await page.goto(url);
			const gate = page.getByRole("button", { name: "Open the page" });
			if (await gate.isVisible()) await gate.click();
			await page.locator("#company-code").waitFor();
			return page;
		}
		async function cmd(page, raw) {
			const box = page.locator("#company-code");
			await box.fill(raw);
			await box.press("Enter");
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
			if (raw.startsWith("POST "))
				assert.match(
					await page.locator("#company-message").innerText(),
					/登録しました/,
				);
		}
		async function day(page, at) {
			const date = page.locator("#company-day");
			await date.fill(at);
			await date.press("Tab");
		}
		const a = await open(),
			b = await open(),
			desk = a.locator("#company-output"),
			status = desk.getByRole("status");
		const seed = fs
			.readFileSync(
				path.resolve(__dirname, "../../cases/grir-maintenance.erp"),
				"utf8",
			)
			.trim()
			.split("\n")
			.filter((s) => s && !s.startsWith("#"));
		for (const line of seed.slice(
			0,
			seed.findIndex((s) => s.includes(" grir-confirm ")),
		))
			await cmd(a, "POST " + line);
		await day(a, "2026-08-31");
		await cmd(a, "MR11 PO-104");
		await desk
			.getByRole("heading", { name: "追加請求待ち　12,800円" })
			.waitFor();
		const ref = desk.getByLabel("仕入先の回答参照");
		async function confirm(reference) {
			await ref.fill(reference);
			await desk
				.getByRole("button", { name: "追加請求なしの回答を記録" })
				.press("Enter");
			await status.filter({ hasText: /回答を記録しました/ }).waitFor();
		}
		await confirm("SUPPLIER-1");
		const sim = desk.getByRole("button", { name: "仕訳を試算" });
		const post = desk.getByRole("button", { name: "GR/IR 差額を転記" });
		await sim.press("Enter");
		await desk.getByText(/借方.*2100.*12,800/).waitFor();
		await desk
			.getByRole("heading", { name: "追加請求待ち　12,800円" })
			.waitFor();
		await cmd(b, "POST 2026-08-31 LATER bill-part GR-A 1 3200");
		await desk.getByText(/確認後に履歴が変更/).waitFor();
		assert.equal(await post.count(), 0);
		await desk
			.getByRole("heading", { name: "追加請求待ち　9,600円" })
			.waitFor();
		await confirm("SUPPLIER-2");
		await sim.press("Enter");
		await desk.getByText(/貸方.*5200.*9,600/).waitFor();
		await post.press("Enter");
		await status.filter({ hasText: /差額を転記しました/ }).waitFor();
		const original = (await status.innerText()).split("　")[0];
		await desk.getByRole("heading", { name: "追加請求待ち　0円" }).waitFor();
		await cmd(a, "MR11 PO-140");
		await desk
			.getByRole("heading", { name: "追加請求待ち　12,800円" })
			.waitFor();
		await cmd(a, "MR11SHOW " + original);
		await day(a, "2026-08-30");
		await desk
			.getByText(original + " はこの基準日で照会できません。")
			.waitFor();
		await day(a, "2026-09-01");
		await desk.getByText("整備仕訳　" + original).waitFor();
		await a.reload();
		await desk.getByText("整備仕訳　" + original).waitFor();
		await desk.getByLabel("取消根拠の参照").fill("AP-REOPEN");
		await sim.press("Enter");
		await desk.getByText(/借方.*5200.*9,600/).waitFor();
		await desk.getByRole("button", { name: "整備を取り消す" }).press("Enter");
		await status.filter({ hasText: /整備仕訳を取り消しました/ }).waitFor();
		await desk
			.getByRole("heading", { name: "追加請求待ち　9,600円" })
			.waitFor();
		assert.equal(
			await desk.getByRole("button", { name: "整備を取り消す" }).count(),
			0,
		);
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await day(a, "2026-08-31");
		await desk.getByRole("heading", { name: "追加請求待ち　0円" }).waitFor();
		assert.doesNotMatch(await desk.innerText(), /AP-REOPEN/);
		await cmd(a, "COMPANY H001");
		await cmd(a, "MR11");
		assert.equal(await desk.locator(".grir-receipt").count(), 0);
		assert.deepEqual(errors, []);
		console.log(
			"MR11/MR11SHOW: two orders, live stale confirmation, simulation, posting, key-date cancellation, reload, keyboard and 320px passed.",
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
