const assert = require("node:assert/strict");
const path = require("node:path");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const host = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	try {
		const base =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" + host.address().port + "/erp-lab/play/academy.html";
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const a = await ctx.newPage(),
			b = await ctx.newPage(),
			admin = await ctx.newPage();
		const errors = [];
		for (const page of [a, b, admin])
			page.on("pageerror", (e) => errors.push(e.message));
		const desk = (p) => p.locator("#company-output");
		async function run(p, c) {
			const input = p.locator("#company-code");
			await input.fill(c);
			await input.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const btn = (p, name) => p.getByRole("button", { name, exact: true });
		const figure = (p, key) =>
			desk(p)
				.locator("dt")
				.filter({ hasText: key + " 資金ポジション" })
				.locator("..")
				.locator("dd");
		await Promise.all([
			a.goto(base + "?company=H001&tcode=F5380"),
			b.goto(base + "?company=H001"),
			admin.goto(base + "?tcode=F5399"),
		]);
		await run(a, "F5380 2026-11-03 EOD");
		await desk(a)
			.getByText(/ポジションは未確認です/)
			.waitFor();
		await run(b, "F0691");
		const request = b.locator(".transfer-requests");
		await request.getByLabel("指図参照").fill("TOP-1101");
		await request.getByLabel("振替予定日").fill("2026-11-01");
		await request.getByLabel("振替額（JPY）").fill("35000");
		await btn(request, "支払依頼を登録").press("Enter");
		await request.getByLabel("リリース日").fill("2026-10-30");
		await btn(request, "支払依頼をリリース").press("Enter");
		await request
			.getByText("Released　リリース済み", { exact: true })
			.waitFor();
		await btn(request, "F111 で支払実行・銀行引落を照会").press("Enter");
		const payment = b.locator(".transfer-payments");
		await payment.getByLabel("支払日").fill("2026-11-01");
		await payment.getByLabel("実行ID").fill("RUN01");
		await payment.getByLabel("振替の内訳").selectOption("lend");
		await btn(payment, "支払を実行して依頼を消し込む").press("Enter");
		await payment.getByText(/受付ID FI-/).waitFor();
		await run(b, "F1680");
		await b
			.getByLabel("架空の銀行明細 XML")
			.setInputFiles(
				path.join(__dirname, "../../cases/treasury/transfer-H001.xml"),
			);
		await b.locator("#bank-import-day").fill("2026-11-02");
		await b.getByRole("button", { name: /内容を検査/ }).press("Enter");
		await b
			.locator("#company-message")
			.filter({ hasText: "検査完了" })
			.waitFor();
		await btn(b, "検査した明細を登録").press("Enter");
		await figure(a, "EOD").filter({ hasText: "5,000円" }).waitFor();
		const pick = (ref) =>
			desk(a)
				.locator(".statement-item")
				.filter({ hasText: ref })
				.getByRole("button");
		await pick("HDB-02").press("Enter");
		await desk(a)
			.getByRole("status")
			.filter({ hasText: "EndToEndId" })
			.waitFor();
		assert.equal(await figure(a, "EOD").innerText(), "5,000円");
		await pick("HDB-01").press("Enter");
		await figure(a, "EOD").filter({ hasText: "40,000円" }).waitFor();
		await run(b, "F5380 2026-11-02 RAW");
		assert.equal(await figure(b, "RAW").innerText(), "5,000円");
		assert.equal(
			await desk(b).getByText("資金照合の履歴", { exact: true }).count(),
			0,
		);
		const editor = desk(admin);
		await editor.getByLabel("プロファイルID", { exact: true }).fill("TREAS");
		await editor.getByLabel("名称", { exact: true }).fill("工場資金当番");
		await editor
			.getByLabel("日末の資金照合を考慮する", { exact: true })
			.uncheck();
		await btn(editor, "定義を保存").press("Enter");
		await editor.getByText("保存済みの版　1", { exact: true }).waitFor();
		await run(a, "F5380 2026-11-03 TREAS");
		assert.equal(await figure(a, "TREAS").innerText(), "5,000円");
		await run(b, "F5399 TREAS");
		await editor
			.getByLabel("日末の資金照合を考慮する", { exact: true })
			.check();
		await btn(editor, "定義を保存").press("Enter");
		await figure(a, "TREAS").filter({ hasText: "40,000円" }).waitFor();
		await desk(b).getByLabel("名称", { exact: true }).fill("古い版からの改定");
		await btn(desk(b), "定義を保存").press("Enter");
		await desk(b)
			.getByRole("status")
			.filter({ hasText: "別の編集で更新" })
			.waitFor();
		await a.reload();
		await figure(a, "TREAS").filter({ hasText: "40,000円" }).waitFor();
		await run(a, "F5380 2026-11-04 TREAS");
		await desk(a)
			.getByRole("button", { name: /資金照合 .* を解除/ })
			.press("Enter");
		await figure(a, "TREAS").filter({ hasText: "5,000円" }).waitFor();
		await run(a, "F5380 2026-11-03 TREAS");
		assert.equal(await figure(a, "TREAS").innerText(), "40,000円");
		await run(b, "COMPANY L001");
		await run(b, "F5380 2026-11-04 TREAS");
		await desk(b)
			.getByText(/ポジションは未確認です/)
			.waitFor();
		assert(!(await desk(b).innerText()).includes("TOP-1101"));
		await run(a, "F5380 2026-11-05 TREAS");
		await pick("HDB-01").press("Enter");
		await figure(a, "TREAS").filter({ hasText: "40,000円" }).waitFor();
		await run(b, "COMPANY H001");
		await run(b, "F111 PR-000001");
		const debitDay = payment.getByLabel("銀行引落記帳日"),
			bankItem = payment.getByLabel("支払口座の出金明細");
		await debitDay.fill("2026-11-01");
		assert.equal(await bankItem.locator("option").count(), 1);
		await debitDay.fill("2026-11-05");
		assert.equal(await bankItem.inputValue(), "BS-2026-11-01-104.1");
		await btn(payment, "引落を預金に記帳").press("Enter");
		await desk(a)
			.getByText("未記帳の振込はありません。", { exact: true })
			.waitFor();
		await run(a, "F5380 2026-11-05 RAW");
		assert.equal(await figure(a, "RAW").innerText(), "40,000円");
		await a.goto(base + "?mode=guide&station=cash-position");
		await a
			.locator("#screen")
			.getByText("そもそも、引落を二度数えるってどういうこと？")
			.press("Enter");
		const cmd = a.locator("#cmd");
		await cmd.fill("40000 5000");
		await cmd.press("Enter");
		await a
			.getByRole("button", { name: "次の作業へ　↵", exact: true })
			.press("Enter");
		await a
			.locator("#screen .statement-item")
			.filter({ hasText: "HDB-02" })
			.getByRole("button")
			.press("Enter");
		await a.locator("#feedback").filter({ hasText: "EndToEndId" }).waitFor();
		await a
			.locator("#screen .statement-item")
			.filter({ hasText: "HDB-01" })
			.getByRole("button")
			.press("Enter");
		await a
			.getByRole("button", { name: "次の作業へ　↵", exact: true })
			.press("Enter");
		const learning = a.locator("#screen");
		await learning.getByLabel("プロファイルID", { exact: true }).fill("SHIFT");
		await learning.getByLabel("名称", { exact: true }).fill("私の資金当番");
		await learning
			.getByLabel("日末の資金照合を考慮する", { exact: true })
			.uncheck();
		await btn(learning, "定義を保存").press("Enter");
		await a
			.locator("#feedback")
			.filter({ hasText: "日末の資金照合" })
			.waitFor();
		await learning
			.getByLabel("日末の資金照合を考慮する", { exact: true })
			.check();
		await btn(learning, "定義を保存").press("Enter");
		await a
			.getByRole("button", { name: "次の作業へ　↵", exact: true })
			.press("Enter");
		await a.reload();
		await learning.getByText("SHIFT 資金ポジション", { exact: true }).waitFor();
		assert.match(await learning.innerText(), /私の資金当番/);
		assert.equal(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		for (const [index, value] of [
			"40000 5000",
			"UNMATCH CM-03",
			"MATCH PAY BS-2026-11-01-104.1",
			"BOOK PAY BS-2026-11-01-104.1",
			"40000 40000",
		].entries()) {
			await cmd.fill(value);
			await cmd.press("Enter");
			await btn(
				a.locator("#buttons"),
				index === 4 ? "当番の結果を見る　↵" : "次の作業へ　↵",
			).press("Enter");
		}
		await btn(a.locator("#buttons"), "この当番をもう一度練習").press("Enter");
		await learning.getByText("EOD 資金ポジション", { exact: true }).waitFor();
		assert(!(await learning.innerText()).includes("私の資金当番"));
		assert.deepEqual(errors, []);
		console.log(
			"320px bank-based positioning: dated confirmation and reset, same-amount rejection, company isolation, versioned cross-tab profiles, stale edit and guided keyboard actions passed.",
		);
	} finally {
		await browser.close();
		if (host) await new Promise((done) => host.close(done));
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
