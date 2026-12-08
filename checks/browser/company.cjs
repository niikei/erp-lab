const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const browser = await launchBrowser(),
		server = process.env.ACADEMY_URL ? null : await serve();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const c = await browser.newContext({
			viewport: { width: 375, height: 812 },
		});
		const errors = [];
		async function open() {
			const p = await c.newPage();
			p.on("pageerror", (e) => errors.push(e.message));
			await p.goto(url);
			const gate = p.getByRole("button", { name: "Open the page" });
			if (await gate.isVisible()) await gate.click();
			await p.locator("#company-code").waitFor();
			return p;
		}
		const a = await open(),
			b = await open();
		async function cmd(p, s, expect) {
			const field = p.locator("#company-code");
			await field.fill(s);
			await field.press("Enter");
			if (expect)
				await p
					.locator("#company-message")
					.filter({ hasText: expect })
					.waitFor();
		}
		const out = (p) => p.locator("#company-output").innerText();
		const n = (p) =>
			p.evaluate(
				() =>
					JSON.parse(localStorage.getItem("erp-lab-company-L001-v1")).length,
			);
		await cmd(a, "/nSE16H BKPF");
		assert.match(await out(a), /CAPITAL/);
		await cmd(a, "FB01");
		const f = a.locator("#wb-form form");
		for (const [field, v] of [
			["docDate", "2026-07-30"],
			["postingDate", "2026-07-31"],
			["reference", "NOTIFY"],
		])
			await f.locator("[name=" + field + "]").fill(v);
		await f.locator("button").press("Enter");
		for (const [key, account] of [
			["40", "5100"],
			["50", "1000"],
		]) {
			for (const [k, v] of Object.entries({ key, account, amount: "425" }))
				await f.locator("[name=" + k + "]").fill(v);
			await f.locator("button").press("Enter");
		}
		await cmd(a, "SE16H ACDOCA");
		await cmd(a, "FB01");
		assert.match(await a.locator("#wb-draft").innerText(), /425/);
		await a
			.getByRole("button", { name: "試算する", exact: true })
			.press("Enter");
		await a
			.getByRole("button", { name: "元帳に転記", exact: true })
			.press("Enter");
		await a
			.locator("#wb-status")
			.filter({ hasText: /NOTIFY を転記/ })
			.waitFor();
		await cmd(b, "FB03 L001 2026 0000000002", /NOTIFY/);
		assert.match(await out(b), /-425/);
		await cmd(a, "SE16H ACDOCA RACCT=5100");
		assert.match(await out(a), /425/);
		assert.doesNotMatch(await out(a), /3000/);
		await Promise.all([
			cmd(a, "POST 2026-07-31 PO7 ME21N RIM WHEEL 4", /PO7/),
			cmd(
				b,
				"POST 2026-07-31 DIRECT FB60 ACME AT-99 2026-07-31 2026-08-10 800",
				/DIRECT/,
			),
		]);
		await cmd(b, "POST 2026-07-31 GR7 MIGO PO7 4", /登録しました.*GR7/);
		await cmd(a, "POST 2026-07-31 INV7 MIRO GR7 12000", /登録しました.*INV7/);
		await cmd(a, "FBL1N RIM");
		assert.match(await out(a), /INV7/);
		assert.doesNotMatch(await out(a), /ACME/);
		const count = await n(a);
		await cmd(a, "POST 2026-07-31 INV7 MIRO GR7 12000", /登録済み/);
		assert.equal(await n(a), count);
		await cmd(a, "POST 2026-07-31 INV7 MIRO GR7 12001", /different content/);
		assert.equal(await n(a), count);
		await cmd(a, "F-53 INV7", /登録しました/);
		await cmd(a, "FBL1N RIM");
		assert.match(await out(a), /該当する明細はありません/);
		await cmd(a, "REPORT 2026-07-30 trial");
		assert.doesNotMatch(await out(a), /425/);
		await cmd(b, "SM37");
		assert.match(await out(b), /FI_CLOSE/);
		await cmd(b, "SM13");
		assert.match(await out(b), /BATCH_FI/);
		await cmd(a, "UNKNOWN99", /未登録/);
		const total = await n(a);
		await a.locator("#nav-guide").click();
		await a.locator("#nav-course").click();
		await a.locator("#nav-system").click();
		assert.equal(await n(a), total);
		await a.close();
		await b.close();
		const fresh = await open();
		await cmd(fresh, "/nFB03 2", /NOTIFY/);
		assert.match(await out(fresh), /425/);
		assert.equal(await n(fresh), total);
		assert.ok(
			await fresh.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await cmd(fresh, "FB01");
		await fresh.locator("#wb-form-reference").fill("UNSENT-L");
		await cmd(fresh, "COMPANY H001", /H001.*親会社/);
		await cmd(fresh, "FB01");
		assert.equal(await fresh.locator("#wb-form-company").inputValue(), "H001");
		assert.equal(await fresh.locator("#wb-form-reference").inputValue(), "");
		await fresh.locator("#wb-form-reference").fill("UNSENT-H");
		await fresh.reload();
		assert.equal(
			await fresh.locator("#wb-form-reference").inputValue(),
			"UNSENT-H",
		);
		await fresh.locator("#company-select").selectOption("L001");
		assert.equal(
			await fresh.locator("#wb-form-reference").inputValue(),
			"UNSENT-L",
		);
		await cmd(
			fresh,
			"POST 2026-10-31 FACTORY-L pool-lend H001 BANK-S1 80000",
			/登録しました/,
		);
		await cmd(fresh, "POOL 2026-10-31", /会社間貸借の照合/);
		assert.match(await out(fresh), /借手の伝票を確認/);
		await fresh
			.getByRole("button", { name: "H001 の銀行照合表" })
			.press("Enter");
		assert.equal(await fresh.locator("#company-select").inputValue(), "H001");
		assert.match(await out(fresh), /H001.*2026-10-31/);
		assert.match(await out(fresh), /銀行明細はまだ登録/);
		await cmd(fresh, "COMPANY H001", /H001.*親会社/);
		const observer = await open();
		await cmd(observer, "POOL 2026-10-31", /会社間貸借の照合/);
		assert.match(await out(observer), /借手の伝票を確認/);
		await cmd(
			fresh,
			"POST 2026-10-31 PARENT-B pool-borrow L001 BANK-S1 80000",
			/登録しました/,
		);
		await observer
			.locator("#company-output")
			.getByRole("cell", { name: "元本一致", exact: true })
			.waitFor();
		assert.equal(
			await observer.locator("#company-select").inputValue(),
			"L001",
		);
		await observer.close();
		await cmd(fresh, "SE16H BKPF BUKRS=H001");
		assert.match(await out(fresh), /PARENT-B|BANK-S1/);
		assert.doesNotMatch(await out(fresh), /NOTIFY|FACTORY-L/);
		await cmd(fresh, "SE16H ACDOCA RBUKRS=L001");
		assert.match(await out(fresh), /該当する明細はありません/);
		await cmd(fresh, "POOL 2026-10-31", /会社間貸借の照合/);
		assert.match(await out(fresh), /元本一致/);
		await fresh
			.locator("#company-output")
			.getByRole("button", { name: "FACTORY-L" })
			.press("Enter");
		assert.equal(await fresh.locator("#company-select").inputValue(), "L001");
		assert.match(
			await fresh.locator("#company-message").innerText(),
			/L001.*BANK-S1/,
		);
		await cmd(fresh, "COMPANY H001", /H001.*親会社/);
		await cmd(
			fresh,
			"POST 2026-11-01 RET pool-repay PARENT-B BANK-R1 35000",
			/登録しました/,
		);
		await cmd(fresh, "POOL 2026-11-01", /会社間貸借の照合/);
		assert.match(await out(fresh), /残元本に差異/);
		await cmd(fresh, "POOL 2026-10-31", /会社間貸借の照合/);
		assert.match(await out(fresh), /元本一致/);
		await cmd(fresh, "POOL 2026-10-30", /会社間貸借の照合/);
		assert.doesNotMatch(await out(fresh), /BANK-S1/);
		await cmd(fresh, "FB03 L001 2026 2", /選択中の会社 H001/);
		await fresh.locator("#nav-guide").click();
		assert.equal(await fresh.locator("#wb-form-company").inputValue(), "L001");
		await fresh.locator("#nav-system").click();
		assert.equal(await fresh.locator("#company-select").inputValue(), "H001");
		const file = fresh.waitForEvent("download");
		await cmd(fresh, "EXPORT", /会社 H001/);
		const download = await file;
		assert.equal(download.suggestedFilename(), "erp-H001.db");
		require("node:child_process").execFileSync("python3", [
			"-c",
			"import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); assert db.execute('select code from company').fetchone()==('H001',); assert db.execute('select sum(amount) from lines where account=?',('2160',)).fetchone()==(-45000,)",
			await download.path(),
		]);
		const workbench = await c.newPage();
		await workbench.goto(new URL("../lab/", url).href);
		await workbench
			.getByLabel("SQLite 帳簿を開く")
			.setInputFiles(await download.path());
		await workbench.waitForURL(/case=file-[0-9a-f]{64}/);
		await workbench
			.locator(".company")
			.filter({ hasText: /^H001$/ })
			.waitFor();
		await workbench.close();
		await cmd(fresh, "COMPANY L001", /L001.*工場/);
		await cmd(
			fresh,
			"POST 2026-11-01 RET pool-collect FACTORY-L BANK-R1 35000",
			/登録しました/,
		);
		await cmd(fresh, "POOL 2026-11-01", /会社間貸借の照合/);
		assert.match(await out(fresh), /元本一致/);
		assert.match(await out(fresh), /45000/);
		assert.ok(
			await fresh.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		assert.deepEqual(errors, []);
		console.log(
			"Company switching, unsubmitted drafts, as-of intercompany matching and repayment, original document drill-down, isolated SAP-style tables and SQLite export passed with normal postings across tabs.",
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
