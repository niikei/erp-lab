const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const c = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const errors = [];
		c.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
		async function open() {
			const p = await c.newPage();
			await p.goto(url);
			const gate = p.getByRole("button", { name: "Open the page" });
			if (await gate.isVisible()) await gate.click();
			await p.locator("#company-code").waitFor();
			return p;
		}
		async function cmd(p, s) {
			const field = p.locator("#company-code");
			await field.fill(s);
			await field.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const a = await open(),
			b = await open();
		const aw = a.locator("#company-output"),
			bw = b.locator("#company-output");
		await cmd(a, "F2547A");
		await cmd(b, "F2728");
		await aw.getByLabel("証憑参照").fill("BANK-430");
		await aw.getByLabel("証憑日").fill("2026-07-28");
		await aw.getByLabel("仕訳明細").fill("5100.ASSY D 43000\n1000 C 43000");
		await aw
			.getByRole("button", { name: "確認を依頼", exact: true })
			.press("Enter");
		await aw.getByRole("heading", { name: "BANK-430　Submitted" }).waitFor();
		const request = await aw.getByLabel("申請一覧").inputValue();
		await bw
			.getByRole("option", { name: /BANK-430.*Submitted/ })
			.waitFor({ state: "attached" });
		await bw.getByLabel("申請一覧").selectOption(request);
		await bw.getByRole("button", { name: "差し戻す" }).press("Enter");
		await bw
			.getByRole("status")
			.filter({ hasText: /Rejected.*AMOUNT/ })
			.waitFor();
		await aw.getByRole("heading", { name: "BANK-430　Rejected" }).waitFor();
		await aw.getByLabel("仕訳明細").fill("5100.ASSY D 4300\n1000 C 4300");
		await aw
			.getByRole("button", { name: "修正した仕訳を再申請" })
			.press("Enter");
		await aw.getByRole("heading", { name: "BANK-430　Submitted" }).waitFor();
		await cmd(b, "F2728 " + request);
		await cmd(a, "POST 2026-07-31 JUL-CLOSE CLOSE");
		await a
			.locator("#company-message")
			.filter({ hasText: "登録しました" })
			.waitFor();
		await b.locator("#company-day").fill("2026-08-01");
		await cmd(b, "F2728 " + request);
		await bw.getByRole("button", { name: "承認して転記" }).press("Enter");
		await bw.getByRole("status").filter({ hasText: "PERIOD-CLOSED" }).waitFor();
		await bw
			.getByRole("button", { name: "F2293 で失敗時の転記期間を照会" })
			.press("Enter");
		await bw.getByRole("heading", { name: "L001　2026-07　Closed" }).waitFor();
		await cmd(b, "F2729 " + request);
		assert.equal(
			await bw.getByRole("button", { name: "承認して転記" }).count(),
			0,
		);
		await bw.locator("summary").filter({ hasText: "Failed" }).press("Enter");
		await bw.getByText(/PERIOD-CLOSED/).waitFor();
		await bw
			.getByRole("button", { name: "F2293 で失敗時の転記期間を照会" })
			.press("Enter");
		await bw.getByRole("heading", { name: "L001　2026-07　Closed" }).waitFor();
		await bw.getByText(/JUL-CLOSE で対象日/).waitFor();
		await bw.getByLabel("照会の基準日").fill("2026-07-30");
		await bw
			.getByRole("button", { name: "期間を照会", exact: true })
			.press("Enter");
		await bw.getByRole("heading", { name: "L001　2026-07　Open" }).waitFor();
		await a.locator("#company-day").fill("2026-08-01");
		await cmd(a, "F2547A " + request);
		await aw.getByLabel("転記日", { exact: true }).fill("2026-08-01");
		await aw
			.getByRole("button", { name: "修正した仕訳を再申請" })
			.press("Enter");
		await aw.getByRole("heading", { name: "BANK-430　Submitted" }).waitFor();
		await cmd(b, "F2728 " + request);
		await bw.getByRole("button", { name: "承認して転記" }).press("Enter");
		await bw
			.getByRole("status")
			.filter({ hasText: /Posted.*\.GL/ })
			.waitFor();
		await aw.getByRole("heading", { name: "BANK-430　Posted" }).waitFor();
		await a.reload();
		await aw.getByRole("heading", { name: "BANK-430　Posted" }).waitFor();
		await aw.locator("summary").filter({ hasText: "Posted" }).press("Enter");
		await aw.getByRole("table", { name: "仕訳明細　元帳 0L・JPY" }).waitFor();
		const txt = await aw.innerText();
		assert.match(txt, /4,300/);
		await cmd(a, "SE16H ACDOCA RACCT=5100");
		assert.match(await aw.innerText(), /4300/);
		assert.doesNotMatch(await aw.innerText(), /43000/);
		await cmd(a, "F2728");
		assert.equal(await aw.getByLabel("申請一覧").locator("option").count(), 1);
		await cmd(a, "F2729 " + request);
		const f = aw.getByLabel("処理担当者");
		await f.fill("AYA");
		await aw.getByRole("button", { name: "担当者で照会" }).press("Enter");
		await aw.getByText("該当する記録はありません。").waitFor();
		assert.equal(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		await cmd(a, "FB01");
		const entry = a.locator("#wb-form form");
		for (const [k, v] of [
			["postingDate", "2026-08-01"],
			["docDate", "2026-07-29"],
			["reference", "OFFICE-31"],
		])
			await entry.locator("[name=" + k + "]").fill(v);
		await entry.locator("button").press("Enter");
		for (const [key, account] of [
			["40", "5100"],
			["50", "1000"],
		]) {
			for (const [k, v] of Object.entries({ key, account, amount: "812" }))
				await entry.locator("[name=" + k + "]").fill(v);
			await entry.locator("button").press("Enter");
		}
		await cmd(a, "F2547A");
		await aw.getByLabel("申請一覧").selectOption("");
		await aw
			.getByRole("button", { name: "FB01 の入力内容を使う" })
			.press("Enter");
		assert.equal(await aw.getByLabel("証憑参照").inputValue(), "OFFICE-31");
		assert.equal(
			await aw.getByLabel("仕訳明細").inputValue(),
			"5100 D 812\n1000 C 812",
		);
		await a.locator("#company-day").fill("2026-08-02");
		await a.locator("#company-day").press("Tab");
		await aw.getByText(/2026-08-02 現在/).waitFor();
		assert.equal(await aw.getByLabel("証憑日").inputValue(), "2026-07-29");
		await aw
			.getByRole("button", { name: "確認を依頼", exact: true })
			.press("Enter");
		await aw.getByRole("heading", { name: "OFFICE-31　Submitted" }).waitFor();
		await cmd(a, "SE16H ACDOCA RACCT=5100");
		assert.doesNotMatch(await aw.innerText(), /812/);
		await cmd(a, "F2293 2026-07-15 2026-08-01");
		await aw.getByText(/JUL-CLOSE で対象日/).waitFor();
		await cmd(a, "F2293 2026-02-30");
		await a
			.locator("#company-message")
			.filter({ hasText: /YYYY-MM-DD/ })
			.waitFor();
		await aw.getByRole("heading", { name: "L001　2026-07　Closed" }).waitFor();
		await a.reload();
		await aw.getByRole("heading", { name: "L001　2026-07　Closed" }).waitFor();
		assert.equal(
			await aw.getByLabel("調べる転記日").inputValue(),
			"2026-07-15",
		);
		await cmd(a, "COMPANY H001");
		await cmd(a, "F2293 2026-07-15 2026-08-01");
		await aw.getByRole("heading", { name: "H001　2026-07　Open" }).waitFor();
		assert.doesNotMatch(await aw.innerText(), /JUL-CLOSE/);
		await cmd(b, "COMPANY H001");
		await cmd(b, "POST 2026-07-31 HQ-CLOSE close");
		await aw.getByRole("heading", { name: "H001　2026-07　Closed" }).waitFor();
		await aw.getByText("2026-07-31　HQ-CLOSE", { exact: true }).press("Enter");
		await aw.getByRole("cell", { name: "HQ-CLOSE", exact: true }).waitFor();
		assert.equal(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		assert.deepEqual(errors, []);
		console.log(
			"Requester and processor on separate tabs: submit, reject, correct, fail after close, resubmit, post once, reopen journal and outbox; historical period evidence, company isolation and cross-tab closing at 320px.",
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
