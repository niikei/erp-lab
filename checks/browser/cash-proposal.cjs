const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");

async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser();
	try {
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 740 },
			hasTouch: true,
		});
		const url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		const p = await ctx.newPage(),
			peer = await ctx.newPage();
		const errors = [];
		for (const page of [p, peer])
			page.on("pageerror", (e) => errors.push(e.message));
		await Promise.all([p.goto(url), peer.goto(url + "?company=H001")]);
		const command = async (page, raw) => {
			const field = page.getByRole("combobox", {
				name: "取引コード",
				exact: true,
			});
			await field.fill(raw);
			await field.press("Enter");
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
		};
		await command(p, "POOL 2026-10-31");
		await p
			.getByRole("button", { name: "同じ基準日で振替案を作る" })
			.press("Enter");
		const panel = p.locator(".cash-proposal"),
			out = panel.locator(".proposal-result");
		const target = panel.getByLabel("子口座の目標残高"),
			minimum = panel.getByLabel("一回の下限"),
			maximum = panel.getByLabel("一回の上限"),
			direction = panel.getByLabel("契約の振替方向");
		async function calc() {
			await panel.getByRole("button", { name: /振替案を計算/ }).press("Enter");
		}
		async function check(signed, why) {
			await out.locator('[data-signed="' + signed + '"]').waitFor();
			assert.match(await out.innerText(), why);
			const balances = await out
				.locator("tbody tr")
				.evaluateAll((rows) =>
					rows
						.map((row) =>
							[...row.cells]
								.slice(1)
								.map((cell) =>
									BigInt(
										cell.textContent.replaceAll(",", "").replace("円", ""),
									),
								),
						)
						.map((r) => r.map(String)),
				);
			assert.equal(
				BigInt(balances[0][0]) + BigInt(balances[1][0]),
				BigInt(balances[0][1]) + BigInt(balances[1][1]),
			);
		}
		await check(80000, /100,000円/);
		await maximum.fill("35000");
		assert.equal(await out.locator("h4").count(), 0);
		await calc();
		await check(35000, /45,000円 が残/);
		await direction.selectOption("down");
		await calc();
		await check(0, /方向/);
		await direction.selectOption("both");
		await target.fill("１２００００");
		await minimum.fill("20001");
		await calc();
		await check(0, /下限/);
		await minimum.fill("20000");
		await calc();
		await check(-20000, /目標残高に達/);
		await target.fill("150000");
		await calc();
		await check(-30000, /送金元の預金残高/);
		await minimum.fill("36000");
		await calc();
		await out.getByText(/上限は下限以上/).waitFor();
		assert.equal(await out.locator("table").count(), 0);
		await minimum.fill("");
		await target.fill("-2");
		await calc();
		await out.getByText(/0以上の整数/).waitFor();
		await maximum.fill("");
		await target.fill("100000");
		await calc();
		await check(0, /すでに目標/);
		await command(peer, "POST 2026-10-31 PARENTFEE expense 5000");
		await peer
			.locator("#company-message")
			.filter({ hasText: /登録しました.*PARENTFEE/ })
			.waitFor();
		await out.getByText(/会社帳簿が更新/).waitFor();
		await target.fill("150000");
		await calc();
		await check(-25000, /25,000円 不足/);
		await command(p, "F3265 2026-10-30");
		await check(80000, /30,000円/);
		await target.fill("150000");
		await calc();
		await check(-30000, /20,000円 不足/);
		assert.ok(
			await p.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await panel.getByRole("link", { name: "目標残高" }).tap();
		await p
			.locator("#term-content h3")
			.filter({ hasText: "target balance" })
			.waitFor();
		await p.keyboard.press("Escape");
		await command(p, "FB03");
		const rows = p.locator("#company-output tbody tr");
		assert.equal(await rows.count(), 1);
		await command(peer, "FB03");
		assert.equal(await peer.locator("#company-output tbody tr").count(), 2);
		assert.deepEqual(errors, []);
		console.log(
			"F3265 passed at 320px: both company books, both directions, limits and funding, exact minimum, dated balances, cross-tab invalidation, glossary, and no postings from previews.",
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
