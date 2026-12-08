const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const context = await browser.newContext({
			viewport: { width: 320, height: 770 },
		});
		const errors = [];
		context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
		async function open() {
			const p = await context.newPage();
			await p.goto(url);
			const gate = p.getByRole("button", { name: "Open the page" });
			if (await gate.isVisible()) await gate.click();
			await p.locator("#company-code").waitFor();
			return p;
		}
		async function cmd(p, raw) {
			const c = p.locator("#company-code");
			await c.fill(raw);
			await c.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const a = await open(),
			b = await open();
		const aw = a.locator("#company-output"),
			bw = b.locator("#company-output");
		async function enterDesk(p, id, day) {
			await p.locator("#company-day").fill(day);
			await p.locator("#company-day").press("Tab");
			await cmd(p, "ZPOOL_INT " + id);
		}
		async function preview(panel) {
			await panel.getByRole("button", { name: "利息を試算" }).press("Enter");
		}
		async function condition(panel, date, bp) {
			const summary = panel.getByText("契約利率と適用開始日", { exact: true });
			await summary.press("Enter");
			await panel.getByLabel("利率の適用開始日").fill(date);
			await panel.getByLabel("年利（bp）").fill(bp);
			await panel.getByRole("button", { name: "条件を登録" }).press("Enter");
			await panel
				.getByRole("status")
				.filter({ hasText: /登録しました/ })
				.waitFor();
		}
		await cmd(a, "POST 2026-08-01 L-80 pool-lend H001 SW-801 100000");
		await cmd(a, "POST 2026-08-01 RA pool-rate L-80 2026-08-01 365");
		await cmd(a, "POST 2026-08-03 RET pool-collect L-80 SW-803 40000");
		await enterDesk(a, "L-80", "2026-08-31");
		await preview(aw);
		await aw.getByRole("heading", { name: /受取利息.*194円/ }).waitFor();
		await enterDesk(b, "L-80", "2026-08-31");
		await condition(bw, "2026-08-04", "730");
		await aw
			.getByRole("status")
			.filter({ hasText: /もう一度試算/ })
			.waitFor();
		assert.equal(
			await aw.getByRole("button", { name: "未収利息を計上" }).count(),
			0,
		);
		await preview(aw);
		await aw.getByRole("heading", { name: /受取利息.*362円/ }).waitFor();
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await aw.getByLabel("利息通知の参照").fill("INT-0831");
		await aw.getByRole("button", { name: "未収利息を計上" }).press("Enter");
		await aw
			.getByRole("status")
			.filter({ hasText: /利息を計上/ })
			.waitFor();
		await preview(aw);
		await aw
			.getByRole("status")
			.filter({ hasText: /計上済みの区間/ })
			.waitFor();
		assert.equal(
			await aw.getByRole("button", { name: "未収利息を計上" }).count(),
			0,
		);
		await cmd(a, "POOL 2026-08-31");
		let loanTable = aw
			.getByRole("table")
			.filter({ hasText: "利息通知 INT-0831" });
		await loanTable.getByText("借手の伝票を確認").waitFor();
		await cmd(b, "COMPANY H001");
		await cmd(b, "POST 2026-08-01 H-52 pool-borrow L001 SW-801 100000");
		await cmd(b, "POST 2026-08-01 RB1 pool-rate H-52 2026-08-01 365");
		await cmd(b, "POST 2026-08-02 RB2 pool-rate H-52 2026-08-04 730");
		await cmd(b, "POST 2026-08-03 RET pool-repay H-52 SW-803 40000");
		await enterDesk(b, "H-52", "2026-08-31");
		await preview(bw);
		await bw.getByLabel("利息通知の参照").fill("INT-0831");
		await bw.getByRole("button", { name: "未払利息を計上" }).press("Enter");
		await loanTable.getByText("利息一致").waitFor();
		await b.locator("#company-day").fill("2026-09-01");
		await b.locator("#company-day").press("Tab");
		await bw.getByLabel("銀行参照").fill("IX-902");
		assert.equal(await bw.getByLabel("決済額（円）").inputValue(), "362");
		await bw.getByRole("button", { name: "利息の入出金を転記" }).press("Enter");
		await bw
			.getByRole("status")
			.filter({ hasText: /預金と未決済利息/ })
			.waitFor();
		await cmd(a, "POOL 2026-09-01");
		await loanTable.getByText("未決済利息に差異").waitFor();
		await cmd(a, "POOL 2026-08-31");
		await loanTable.getByText("利息一致").waitFor();
		await enterDesk(a, "L-80", "2026-09-02");
		await aw.getByLabel("銀行参照").fill("IX-902");
		await aw.getByRole("button", { name: "利息の入出金を転記" }).press("Enter");
		await aw
			.getByRole("status")
			.filter({ hasText: /預金と未決済利息/ })
			.waitFor();
		await a.reload();
		await aw.getByText("利息の計上・決済履歴", { exact: true }).waitFor();
		assert.equal(
			await aw.getByRole("button", { name: "利息の入出金を転記" }).count(),
			0,
		);
		const showEvidence = async () => {
			const summary = aw
				.locator("summary")
				.filter({ hasText: /INT-0831.*の証跡/ });
			await summary.press("Enter");
			const details = summary.locator("..");
			await details.getByText("仕訳明細　元帳 0L・JPY").waitFor();
			return details;
		};
		let evidence = await showEvidence();
		await evidence.getByText("銀行明細と未照合").waitFor();
		const payment = (
			await evidence.getByRole("heading", { name: /決済伝票/ }).innerText()
		)
			.split(" ")
			.pop();
		await cmd(a, "POST 2026-09-02 S-902 bank-line IX-902 IN 362");
		await cmd(a, "POST 2026-09-02 M-902 reconcile S-902 " + payment);
		await enterDesk(a, "L-80", "2026-09-02");
		evidence = await showEvidence();
		await evidence.getByText(/銀行明細 S-902.*照合伝票 M-902/).waitFor();
		assert.ok(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await enterDesk(a, "L-80", "2026-08-31");
		evidence = await showEvidence();
		await evidence.getByText("2026-08-31 までの利息決済は0件です。").waitFor();
		assert.doesNotMatch(await evidence.innerText(), /S-902/);
		await cmd(a, "POOL 2026-09-02");
		await loanTable.getByText("利息一致").waitFor();
		const principal = aw.getByRole("table").filter({ hasText: "元本一致" });
		assert.match(await principal.innerText(), /60,000/);
		assert.equal(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		assert.deepEqual(errors, []);
		console.log(
			"Interest: independent L001/H001 books, tier dates, stale preview, month-end accrual, staggered settlements, key-date mirror comparison, reload and 320px controls passed.",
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
