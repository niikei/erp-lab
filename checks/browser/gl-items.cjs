const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	try {
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const a = await ctx.newPage(),
			b = await ctx.newPage();
		const url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		for (const p of [a, b]) {
			await p.goto(url);
			await p.locator("#company-code").waitFor();
		}
		async function command(p, cmd) {
			const field = p.locator("#company-code");
			await field.fill(cmd);
			await field.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
			if (cmd.startsWith("POST "))
				assert.match(
					await p.locator("#company-message").innerText(),
					/登録しました/,
				);
		}
		const seed = fs
			.readFileSync(
				path.resolve(__dirname, "../../cases/gl-clearing.erp"),
				"utf8",
			)
			.trim()
			.split("\n")
			.filter((r) => !r.startsWith("#"));
		for (const line of seed.slice(
			0,
			seed.findIndex((r) => r.includes(" gl-clear ")),
		))
			await command(a, "POST " + line);
		const root = a.locator("#company-output"),
			list = root.locator(".gl-result");
		await command(a, "F2217 2100 OPEN 2026-07-31 0L PO-A");
		await list
			.getByText(
				/5 件.*借方取引高 16,000円.*貸方取引高 16,000円.*選択明細の純額 0円/,
			)
			.waitFor();
		const receipt = list.locator("summary").filter({ hasText: /GR-A1$/ });
		await receipt.press("Enter");
		await list
			.getByRole("cell", { name: "PO-A", exact: true })
			.first()
			.waitFor();
		await a.reload();
		await list.getByText(/5 件.*純額 0円/).waitFor();
		await command(a, "FBL3N 2100 ALL 2026-07-20..2026-07-31 0L PO-A");
		await list.getByText(/2 件.*純額 9,600円/).waitFor();
		await command(a, "FBL3N 1000 OPEN");
		await a
			.locator("#company-message")
			.filter({ hasText: /未消込管理/ })
			.waitFor();
		const date = a.locator("#company-day");
		await date.fill("2026-08-01");
		await date.press("Tab");
		await command(a, "F.13 PO-B");
		const test = root.getByRole("button", { name: "テスト実行" }),
			commit = root.getByRole("button", { name: "この明細を消し込む" });
		await test.press("Enter");
		await root.getByText(/差額が残る/).waitFor();
		assert.equal(await commit.isVisible(), false);
		await root.getByLabel("発注番号").selectOption("PO-A");
		await test.press("Enter");
		assert.equal(
			await commit.evaluate((e) => e === document.activeElement),
			true,
		);
		await command(b, "POST 2026-08-01 PEER gl-clear PO-A");
		await root.getByText(/明細が変わりました/).waitFor();
		assert.equal(await commit.isVisible(), false);
		await command(b, "POST 2026-08-02 REOPEN gl-reset PEER CHECK");
		await date.fill("2026-08-03");
		await date.press("Tab");
		await root
			.getByRole("heading", { name: /2100 GR\/IR.*2026-08-03/ })
			.waitFor();
		await root.getByText(/PO-A.*5件.*差額 0円/).waitFor();
		await test.press("Enter");
		await commit.press("Enter");
		const message = root.getByRole("status");
		await message.filter({ hasText: /仕訳の増減は0行/ }).waitFor();
		const id = (await message.innerText()).match(/FI-\d+/)[0];
		await command(a, "F2217 2100 CLEARED 2026-08-01 0L PO-A");
		const clear = list.locator("summary").filter({ hasText: /GR-A1.*PEER$/ });
		await clear.press("Enter");
		await list.getByRole("cell", { name: "BILL-A3", exact: true }).waitFor();
		assert.doesNotMatch(await list.innerText(), /REOPEN|FI-\d+/);
		await date.fill("2026-07-31");
		await date.press("Tab");
		await command(a, "F.13 PO-A");
		await test.press("Enter");
		await root.getByText(/締め済期間または最終転記日/).waitFor();
		assert.equal(await commit.isVisible(), false);
		await date.fill("2026-08-03");
		await date.press("Tab");
		await command(a, "F2217 2100 OPEN 2026-08-02 0L PO-A");
		await list
			.locator("summary")
			.filter({ hasText: /GR-A1.*REOPEN$/ })
			.waitFor();
		await command(a, "FBRA " + id + " REVIEW");
		await a
			.locator("#company-message")
			.filter({ hasText: /登録しました/ })
			.waitFor();
		await command(a, "F2217 2100 OPEN 2026-08-03 0L PO-A");
		await list.getByText(/5 件.*純額 0円/).waitFor();
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await command(a, "COMPANY H001");
		await command(a, "F2217 2100 ALL 2026-08-03");
		await list.getByText(/0 件.*純額 0円/).waitFor();
		console.log(
			"G/L status, posting interval, both company books, historical trace, peer invalidation, test run, zero-line clearing, reset and grouped balances passed at 320px.",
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
