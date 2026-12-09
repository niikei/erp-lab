const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	try {
		const base =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const sender = await ctx.newPage(),
			receiver = await ctx.newPage(),
			second = await ctx.newPage();
		const errors = [];
		for (const p of [sender, receiver, second])
			p.on("pageerror", (e) => errors.push(e.message));
		await Promise.all([
			sender.goto(base + "?company=H001"),
			receiver.goto(base),
			second.goto(base + "?company=H001"),
		]);
		async function run(p, cmd) {
			const field = p.locator("#company-code");
			await field.fill(cmd);
			await field.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const payPanel = (p) => p.locator(".transfer-payments"),
			reqPanel = (p) => p.locator(".transfer-requests");
		const button = (root, name) =>
			root.getByRole("button", { name, exact: true });
		await run(sender, "F0691");
		const form = reqPanel(sender);
		await form.getByLabel("指図参照").fill("TOP-1101");
		await form.getByLabel("振替予定日").fill("2026-11-01");
		await form.getByLabel("振替額（JPY）").fill("35000");
		await button(form, "支払依頼を登録").press("Enter");
		await run(second, "F111 PR-000001");
		await payPanel(second)
			.getByText(/リリースしてから/)
			.waitFor();
		await form.getByLabel("リリース日").fill("2026-10-30");
		await button(form, "支払依頼をリリース").press("Enter");
		await run(receiver, "F0691 PR-000001");
		await button(form, "F111 で支払実行・銀行引落を照会").press("Enter");
		for (const p of [sender, second]) {
			await payPanel(p).getByLabel("支払日").fill("2026-10-31");
			await payPanel(p).getByLabel("実行ID").fill("NOV01");
			await payPanel(p).getByLabel("振替の内訳").selectOption("lend");
		}
		await button(payPanel(sender), "支払を実行して依頼を消し込む").press(
			"Enter",
		);
		await payPanel(sender)
			.getByText(/支払日はリリース日と振替予定日以降/)
			.waitFor();
		for (const p of [sender, second])
			await payPanel(p).getByLabel("支払日").fill("2026-11-01");
		await Promise.all(
			[sender, second].map((p) =>
				button(payPanel(p), "支払を実行して依頼を消し込む").evaluate((b) =>
					b.click(),
				),
			),
		);
		await payPanel(sender)
			.getByText(/受付ID FI-/)
			.waitFor();
		await payPanel(sender)
			.getByText("消込伝票の仕訳を読む", { exact: true })
			.press("Enter");
		const journal = payPanel(sender).locator(".fi-entry");
		assert.match(await journal.innerText(), /1160/);
		assert.match(await journal.innerText(), /2185/);
		assert.equal(
			await sender.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		const release = reqPanel(receiver).locator(".transfer-release");
		await release.getByText("Cleared　依頼消込済み", { exact: true }).waitFor();
		for (const [day, status] of [
			["2026-10-29", "Created"],
			["2026-10-30", "Released"],
			["2026-11-01", "Cleared"],
		]) {
			await release.getByLabel("処理状況の照会基準日").fill(day);
			await release.getByText(new RegExp("時点　" + status)).waitFor();
		}
		await run(receiver, "F0691");
		await reqPanel(receiver)
			.getByLabel("依頼の処理状況（最新）")
			.selectOption("Cleared");
		await reqPanel(receiver).getByText("Cleared　1件").waitFor();
		await run(receiver, "SE16H ACDOCA RACCT=1160");
		assert(
			!/35000/.test(await receiver.locator("#company-output").innerText()),
		);
		await run(second, "F2332 2026-11-01 2026-11-30 0 H001 POSITION");
		const amounts = second.locator(".cash-flow-company dd");
		await amounts.nth(0).filter({ hasText: "30,000円" }).waitFor();
		await amounts.nth(1).filter({ hasText: "-35,000円" }).waitFor();
		await amounts.nth(2).filter({ hasText: "-5,000円" }).waitFor();
		await run(sender, "FF_5");
		await button(sender, "11月の同額振替二件を使う").press("Enter");
		await sender.getByRole("button", { name: /内容を検査/ }).press("Enter");
		await sender
			.locator("#company-output")
			.getByRole("link", { name: "EndToEndId" })
			.first()
			.waitFor();
		await button(sender, "検査した明細を登録").press("Enter");
		await sender
			.locator("#company-message")
			.filter({ hasText: /銀行明細を登録しました/ })
			.waitFor();
		await run(sender, "F111 PR-000001");
		const panel = payPanel(sender),
			sel = panel.getByLabel("支払口座の出金明細");
		await panel.getByLabel("銀行引落記帳日").fill("2026-11-01");
		const choose = async (ref) =>
			sel.selectOption(
				await sel
					.locator("option")
					.filter({ hasText: ref })
					.getAttribute("value"),
			);
		await choose("HDB-02");
		await button(panel, "引落を預金に記帳").press("Enter");
		await panel.getByText(/未照合の出金明細/).waitFor();
		await choose("HDB-01");
		await button(panel, "引落を預金に記帳").press("Enter");
		await panel.getByText(/銀行引落記帳済み　HDB-01/).waitFor();
		await sender.reload();
		await payPanel(sender)
			.getByText(/銀行引落記帳済み　HDB-01/)
			.waitFor();
		await button(payPanel(sender), "F1520 で銀行照合を開く").press("Enter");
		const checkbox = sender.getByRole("checkbox", {
			name: /FI-.*-35000|FI-.*-35,000/,
		});
		await checkbox.first().check();
		await button(sender, "選択した仕訳と照合する").press("Enter");
		await button(sender, "この照合を取り消す").waitFor();
		await run(sender, "SE16H ACDOCA RACCT=2185");
		assert.equal(await sender.locator("#company-output tbody tr").count(), 2);
		assert.equal(
			await sender.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		await amounts.nth(0).filter({ hasText: "-5,000円" }).waitFor();
		assert.equal(await amounts.nth(1).innerText(), "0円");
		assert.equal(await amounts.nth(2).innerText(), "-5,000円");
		assert.deepEqual(errors, []);
		console.log(
			"F111 passed: dated release and payment, concurrent identical runs, two independent books, clearing filter, exact debit among two equal amounts, and reload.",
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
