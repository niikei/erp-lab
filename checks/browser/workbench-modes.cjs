const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser(),
		url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
	try {
		const p = await browser.newPage({ viewport: { width: 375, height: 812 } }),
			errors = [];
		p.on("pageerror", (e) => errors.push(e.message));
		await p.goto(url);
		const gate = p.getByRole("button", { name: "Open the page" });
		if (await gate.isVisible()) await gate.click();
		const click = async (name) => {
			const el = p.getByRole("button", { name, exact: true });
			await el.focus();
			await el.press("Enter");
		};
		const form = p.locator("#wb-form form");
		const val = (name, value) =>
			form.locator('[name="' + name + '"]').fill(value);
		const submit = () => form.locator("button[type=submit]").press("Enter");
		const state = () => p.locator("#wb-status").innerText();
		async function header(ref, doc, date) {
			await val("docDate", doc);
			await val("postingDate", date);
			await val("reference", ref);
			await submit();
		}
		async function item(key, account, amount) {
			await val("key", key);
			await val("account", account);
			await val("amount", amount);
			await submit();
		}
		await p.locator("#nav-guide").press("Enter");
		await header("BK-731", "2026-07-31", "2026-07-30");
		assert.match(await state(), /証憑日以降/);
		await header("BK-731", "2026-07-31", "2026-07-31");
		await form
			.getByRole("combobox", { name: "Posting Key の候補" })
			.selectOption("40");
		assert.equal(await form.locator("[name=key]").inputValue(), "40");
		await form
			.getByRole("combobox", { name: "G/L Account の候補" })
			.selectOption("5100");
		await val("amount", "600");
		await submit();
		await click("試算する");
		assert.match(await state(), /2行以上/);
		await item("50", "1000", "600");
		await click("試算する");
		await p.reload();
		await click("元帳に転記");
		await click("試算表");
		assert.match(await p.locator("#wb-result").innerText(), /99400/);
		await click("伝票一覧");
		await click("0000000002");
		assert.match(await p.locator("#wb-result").innerText(), /5100/);
		assert.equal(await p.locator("#meter").evaluate((e) => e.value), 0);
		assert.equal(
			await p.getByRole("button", { name: "業務端末へ進む" }).count(),
			0,
		);
		await val("before", "100,000");
		await val("after", "100000");
		await val("fee", "600");
		await submit();
		assert.match(await state(), /1000 預金の借方残高/);
		assert.equal(await p.locator("#wb-asof").inputValue(), "2026-07-31");
		await click("1000");
		assert.match(
			await p.locator("#wb-result").innerText(),
			/2026-07-31\s+FI-1\s+2\s+600/,
		);
		await p.locator("#wb-asof").fill("2026-07-30");
		await click("試算表");
		const bank = p
			.locator("#wb-result tbody tr")
			.filter({ has: p.getByRole("button", { name: "1000", exact: true }) });
		assert.equal(await bank.locator("td").nth(4).innerText(), "100000");
		await click("1000");
		assert.doesNotMatch(
			await p.locator("#wb-result").innerText(),
			/2026-07-31\s+FI-1\s+2\s+600/,
		);
		await click("伝票一覧");
		assert.doesNotMatch(await p.locator("#wb-result").innerText(), /BK-731/);
		await val("after", "９９，４００");
		await val("fee", "6,00");
		await submit();
		assert.match(await state(), /5100 費用の借方残高/);
		await val("fee", "600");
		await submit();
		assert.equal(await p.locator("#wb-receipt").innerText(), "照合済");
		await p.reload();
		await p.getByRole("button", { name: "業務端末へ進む" }).waitFor();
		assert.match(await p.locator("#wb-form").innerText(), /照合済/);
		await click("業務端末へ進む");
		await p.locator("#company-code").fill("FB01");
		await p.locator("#company-code").press("Enter");
		await header("COUNTER-1", "2026-08-12", "2026-08-13");
		await item("40", "1000", "1250");
		await item("50", "4000", "1250");
		await click("試算する");
		await click("明細に戻る");
		await click("末尾の明細を取り消す");
		await item("50", "4000", "1250");
		await click("試算する");
		await click("元帳に転記");
		await click("次の伝票を入力");
		await header("TRAVEL", "2026-08-15", "2026-08-15");
		await item("40", "5100", "50");
		await item("50", "1000", "50");
		await click("試算する");
		await click("元帳に転記");
		await p
			.locator("#wb-status")
			.filter({ hasText: /TRAVEL を転記/ })
			.waitFor();
		await click("試算表");
		assert.match(await p.locator("#wb-result").innerText(), /101200/);
		await p.locator("#wb-asof").fill("2026-08-12");
		await click("伝票一覧");
		assert.doesNotMatch(
			await p.locator("#wb-result").innerText(),
			/COUNTER-1|TRAVEL/,
		);
		await p.locator("#wb-asof").fill("2026-08-13");
		await click("試算表");
		assert.equal(await bank.locator("td").nth(4).innerText(), "101250");
		await click("1000");
		assert.doesNotMatch(await p.locator("#wb-result").innerText(), /FI-2/);
		await p.locator("#wb-asof").fill("2026-02-30");
		await click("試算表");
		assert.match(await p.locator("#wb-query-status").innerText(), /暦/);
		assert.equal(await p.locator("#wb-result table").count(), 0);
		const pending = p.waitForEvent("download");
		await click("SQLite を保存");
		const download = await pending;
		execFileSync("python3", [
			"-c",
			"import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); assert db.execute('select reference,doc_date from vouchers order by reference').fetchall()==[('COUNTER-1','2026-08-12'),('TRAVEL','2026-08-15')]; assert db.execute(\"select sum(amount) from lines where account='1000'\").fetchone()==(101200,)",
			await download.path(),
		]);
		assert.ok(
			await p.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await p.keyboard.press("Escape");
		await p.locator("#nav-guide").press("Enter");
		await click("試算表");
		assert.match(await p.locator("#wb-result").innerText(), /99400/);
		await click("見本の帳簿で初めから練習");
		await form.locator("[name=docDate]").waitFor();
		await p.keyboard.press("Escape");
		await p.goto(url + "?station=fb01");
		await p.locator("#cmd").fill("FB01");
		await p.locator("#cmd").press("Enter");
		await p.locator("#buttons button").first().press("Enter");
		const c = p.locator("#voucher-editor form");
		for (const n of ["docDate", "postingDate"])
			await c.locator('[name="' + n + '"]').fill("2026-07-31");
		await c.locator("[name=reference]").fill("BK-731");
		await c.locator("button").press("Enter");
		await p.locator("#buttons button").first().press("Enter");
		await c.locator("[name=key]").fill("40");
		await c.locator("[name=account]").fill("5100");
		await c.locator("[name=amount]").fill("600");
		await c.locator("button").press("Enter");
		await p.waitForFunction(
			() => document.activeElement.id === "voucher-editor-key",
		);
		assert.equal(await c.locator("[name=amount]").inputValue(), "");
		assert.equal(await p.locator("#meter").evaluate((e) => e.value), 2);
		assert.deepEqual(errors, []);
		console.log(
			"Guided fee and editable FB01 fields, dropdowns, independent free journals, date validation, reload, exported balances, mobile layout and keyboard navigation passed.",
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
