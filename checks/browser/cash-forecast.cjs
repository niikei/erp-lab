const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const srv = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	try {
		const base =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" + srv.address().port + "/erp-lab/play/academy.html";
		const ctx = await browser.newContext({
				viewport: { width: 320, height: 780 },
			}),
			a = await ctx.newPage(),
			b = await ctx.newPage(),
			h = await ctx.newPage(),
			errors = [];
		for (const p of [a, b, h]) p.on("pageerror", (e) => errors.push(e.message));
		await Promise.all([
			a.goto(base + "?tcode=F2332"),
			b.goto(base),
			h.goto(base + "?company=H001"),
		]);
		const desk = (p) => p.locator(".cash-flow-desk"),
			section = (p, c) =>
				desk(p).locator('.cash-flow-company[data-company="' + c + '"]');
		async function run(p, cmd) {
			await p.locator("#company-tool h2").waitFor();
			const f = p.locator("#company-code");
			await f.fill(cmd);
			await f.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const button = (area, name) =>
			area.getByRole("button", { name, exact: true });
		async function figure(p, c, name, money) {
			await section(p, c)
				.locator("dt", { hasText: name })
				.locator("xpath=following-sibling::dd[1]")
				.filter({ hasText: money })
				.waitFor();
		}
		await figure(a, "L001", "基準日の帳簿預金", "100,000円");
		await desk(a).getByLabel("予測末日", { exact: true }).fill("2026-07-01");
		await button(desk(a), "条件を適用").press("Enter");
		await desk(a)
			.getByRole("status")
			.filter({ hasText: /実績の開始日 ≦ 基準日/ })
			.waitFor();
		assert.equal(
			await desk(a).getByLabel("予測末日", { exact: true }).inputValue(),
			"2026-07-01",
		);
		await desk(a).getByLabel("予測末日", { exact: true }).fill("2026-08-31");
		await button(desk(a), "条件を適用").press("Enter");
		await figure(a, "L001", "基準日の帳簿預金", "100,000円");

		const ops = [
			"2026-07-24 AR-A ar-invoice AO S-71 2026-07-24 2026-08-10 10000",
			"2026-07-24 AR-B ar-invoice AO S-72 2026-07-24 2026-08-10 10000",
			"2026-07-27 AP-A ap-invoice AO V-71 2026-07-27 2026-08-05 24000",
			"2026-07-28 AR-Y ar-invoice YUKI Y-82 2026-07-28 2026-08-22 6000",
			"2026-07-31 BANK cash AO 10000",
		];
		for (const ev of ops) {
			await run(b, "POST " + ev);
			await b
				.locator("#company-message")
				.filter({ hasText: /登録しました/ })
				.waitFor();
		}
		await run(a, "F2332 2026-07-31 2026-08-31 20000 GROUP FORECAST");
		await figure(a, "L001", "留保後に送り出せる上限", "66,000円");
		await figure(a, "H001", "基準日の帳簿預金", "30,000円");
		await run(b, "F0691");
		const request = b.locator(".transfer-requests");
		await request.getByLabel("指図参照").fill("SW-731");
		await request.getByLabel("振替予定日").fill("2026-07-31");
		await request.getByLabel("振替額（JPY）").fill("8000");
		await button(request, "支払依頼を登録").press("Enter");
		await request.getByLabel("リリース日").fill("2026-07-31");
		await button(request, "支払依頼をリリース").press("Enter");
		await figure(a, "L001", "留保後に送り出せる上限", "58,000円");
		await button(section(a, "L001"), "会社の資金明細（F0735）").press("Enter");
		await desk(a).getByLabel("確度区分").selectOption("LAB_REQ");
		await desk(a)
			.getByRole("button", { name: "支払依頼 PR-000001 を開く" })
			.waitFor();
		await run(b, "F111 PR-000001");
		const pay = b.locator(".transfer-payments");
		await pay.getByLabel("振替の内訳").selectOption("lend");
		await pay.getByLabel("支払日").fill("2026-07-31");
		await pay.getByLabel("実行ID").fill("RUN31");
		await button(pay, "支払を実行して依頼を消し込む").press("Enter");
		await desk(a)
			.getByRole("status")
			.filter({ hasText: /^0 明細/ })
			.waitFor();
		await desk(a).getByLabel("確度区分").selectOption("SI_CIT");
		await desk(a)
			.getByRole("status")
			.filter({ hasText: /^1 明細/ })
			.waitFor();
		await desk(a)
			.getByRole("button", { name: /L001 .* の原伝票/ })
			.press("Enter");
		await desk(a)
			.locator(".cash-flow-source")
			.getByText(/2185/)
			.first()
			.waitFor();
		await button(desk(a), "資金繰り予測へ戻る（F2332）").press("Enter");
		await figure(a, "L001", "期間中の最低予測残高（2026-08-05）", "78,000円");
		await figure(a, "L001", "予測末日の残高", "94,000円");
		const graph = section(a, "L001").getByRole("slider", {
			name: "L001 の変動日",
		});
		await graph.press("Home");
		await graph.press("ArrowRight");
		assert.match(
			await graph.getAttribute("aria-valuetext"),
			/2026-08-05.*78,000円/,
		);
		await button(section(a, "L001"), "この日の資金明細（F0735）").press(
			"Enter",
		);
		await button(desk(a), "L001 AP-A の原伝票").waitFor();
		await button(desk(a), "資金繰り予測へ戻る（F2332）").press("Enter");

		await button(section(a, "L001"), "AO 2026-08-10 1100 の明細").press(
			"Enter",
		);
		await desk(a)
			.getByRole("status")
			.filter({ hasText: /^3 明細/ })
			.waitFor();
		await button(desk(a), "L001 AR-B の原伝票").press("Enter");
		await desk(a)
			.locator(".cash-flow-source")
			.getByText("S-72", { exact: true })
			.waitFor();
		await button(desk(a), "元の明細に戻る").press("Enter");
		assert.equal(
			await a.evaluate(() => document.activeElement.dataset.doc),
			"AR-B",
		);
		await a.reload();
		await desk(a)
			.getByRole("status")
			.filter({ hasText: /^3 明細/ })
			.waitFor();
		await run(b, "POST 2026-08-01 CLR clear AR-A BANK");
		await b
			.locator("#company-message")
			.filter({ hasText: /登録しました/ })
			.waitFor();
		await run(a, "F2332 2026-08-01 2026-08-31 20000 L001 FORECAST");
		await button(section(a, "L001"), "AO 2026-08-10 1100 の明細").press(
			"Enter",
		);
		await desk(a)
			.getByRole("status")
			.filter({ hasText: /^1 明細/ })
			.waitFor();
		await button(desk(a), "L001 AR-B の原伝票").waitFor();
		await run(a, "F2332 2026-07-31 2026-08-31 20000 GROUP ACTUAL 2026-07-31");
		await figure(a, "L001", "期間の入金", "10,000円");
		await figure(a, "H001", "期間の入金", "0円");
		await run(a, "F2332 2026-07-31 2026-08-31 20000 L001 POSITION");
		await figure(a, "L001", "引落を見込んだ残高", "102,000円");
		await run(a, "F3265 2026-07-31");
		await a
			.locator(".cash-proposal-forecast")
			.filter({ hasText: /58,000円/ })
			.waitFor();
		await button(a, "送金上限の根拠を開く（F2332）").press("Enter");
		await figure(a, "L001", "留保後に送り出せる上限", "58,000円");
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		assert.deepEqual(errors, []);
		console.log(
			"Cash forecasting passed: legal entities, two identical invoices, unapplied cash and vendor separation, dated release → in transit, source evidence, historical clearing, period actuals, cash concentration, keyboard, reload and 320px.",
		);
	} finally {
		await browser.close();
		srv?.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
