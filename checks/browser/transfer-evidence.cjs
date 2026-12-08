const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const host = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser();
	try {
		const base =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" + host.address().port + "/erp-lab/play/academy.html";
		const context = await browser.newContext({
			viewport: { width: 320, height: 740 },
			hasTouch: true,
		});
		const [desk, plant, parent] = await Promise.all([
			context.newPage(),
			context.newPage(),
			context.newPage(),
		]);
		const errors = [];
		for (const p of [desk, plant, parent])
			p.on("pageerror", (e) => errors.push(e.message));
		await Promise.all([
			desk.goto(base + "?company=H001"),
			parent.goto(base + "?company=H001"),
			plant.goto(base),
		]);
		async function run(p, code) {
			const command = p.locator("#company-code");
			await command.fill(code);
			await command.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		async function importNovember(p, xml) {
			await run(p, "FF_5");
			if (xml) {
				await p.locator("#bank-import-file").setInputFiles({
					name: "bank.xml",
					mimeType: "application/xml",
					buffer: Buffer.from(xml),
				});
				await p.locator("#bank-import-day").fill("2026-11-02");
			} else
				await p.getByRole("button", { name: "11月の同額振替二件を使う" }).tap();
			await p.getByRole("button", { name: /内容を検査/ }).press("Enter");
			await p
				.locator("#company-output")
				.getByRole("link", { name: "EndToEndId" })
				.first()
				.waitFor();
			await p
				.getByRole("button", { name: "検査した明細を登録" })
				.press("Enter");
			await p
				.locator("#company-message")
				.filter({ hasText: "銀行明細を登録しました。" })
				.waitFor();
		}
		await run(desk, "F0691");
		const form = desk.locator(".transfer-requests");
		await form.getByLabel("指図参照").fill("TOP-1101");
		await form.getByLabel("振替予定日").fill("2026-11-01");
		await form.getByLabel("振替額（JPY）").fill("35000");
		await form.getByRole("button", { name: "支払依頼を登録" }).press("Enter");
		const results = desk.locator(".transfer-evidence");
		const asOf = desk.getByLabel("明細の取込基準日");
		const refresh = desk.getByRole("button", { name: "両口座の明細を照会" });
		await asOf.fill("2026-11-02");
		await refresh.press("Enter");
		await results
			.getByText(/EndToEndId はありません/)
			.nth(1)
			.waitFor();
		await importNovember(parent);
		await results.getByText("HDB-01", { exact: true }).waitFor();
		assert.equal(await results.getByText(/EndToEndId はありません/).count(), 1);
		await importNovember(plant);
		await results.getByText("LCR-01", { exact: true }).waitFor();
		assert.equal(
			await results
				.getByText("参照・金額・向きが一致", { exact: true })
				.count(),
			2,
		);
		assert.doesNotMatch(await results.innerText(), /HDB-02|LCR-02/);
		await asOf.fill("2026-11-01");
		await refresh.press("Enter");
		await results.getByText(/EndToEndId はありません/).waitFor();
		assert.doesNotMatch(await results.innerText(), /LCR-01/);
		await asOf.fill("2026-11-02");
		await refresh.tap();
		await results.getByText("LCR-01", { exact: true }).waitFor();
		await desk.getByRole("button", { name: "L001 の銀行明細を照会" }).tap();
		await desk
			.locator("#company-output")
			.getByText("LCR-01", { exact: true })
			.waitFor();
		await desk
			.getByRole("button", { name: "← 支払依頼 PR-000001 に戻る" })
			.press("Enter");
		await desk.getByRole("heading", { name: "支払依頼 PR-000001" }).waitFor();
		assert.equal(await asOf.inputValue(), "2026-11-02");
		await desk.reload();
		await results.getByText("LCR-01", { exact: true }).waitFor();
		assert.equal(await asOf.inputValue(), "2026-11-02");
		await run(plant, "F1520 2026-11-02 BS-2026-11-02-104.2");
		const item = plant.locator(".bank-work-detail");
		await item.getByRole("link", { name: "EndToEndId" }).waitFor();
		assert.match(await item.innerText(), /LCR-01/);
		assert.match(await item.innerText(), /TOP-1101/);
		// Probe a separately reported batch and duplicate references. No row can
		// prove a single instruction's amount exclusively from an entry total.
		const xml = (
			await fs.readFile(
				path.join(__dirname, "../../cases/treasury/transfer-L001.xml"),
				"utf8",
			)
		)
			.replaceAll("L001-NOV02", "L001-NOV02-B")
			.replace(">104<", ">105<")
			.replace(">20000<", ">90000<")
			.replace(
				">90000</Amt>\n        <CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-11-02",
				">160000</Amt>\n        <CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-11-02",
			)
			.replace("2026-10-31", "2026-11-02")
			.replaceAll("LCR-01", "LCR-B1")
			.replaceAll("LCR-02", "LCR-B2")
			.replace("TOP-1102", "NOTPROVIDED")
			.replace(
				"<NtryDtls><TxDtls><Refs><EndToEndId>TOP-1101",
				"<NtryDtls><Btch><NbOfTxs>2</NbOfTxs></Btch><TxDtls><Refs><EndToEndId>TOP-1101",
			);
		await asOf.fill("2026-11-02");
		await refresh.press("Enter");
		await importNovember(plant, xml);
		await results.getByText("LCR-B1", { exact: true }).waitFor();
		assert.match(await results.innerText(), /合算の可能性/);
		assert.match(await results.innerText(), /同じ指図参照が複数行/);
		assert.doesNotMatch(await results.innerText(), /LCR-B2/);
		assert.ok(
			await desk.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		assert.deepEqual(errors, []);
		console.log(
			"Two-account evidence, reversed entry order, different receipt dates, cross-tab delivery, missing and repeated references, batch ambiguity and 320px controls passed.",
		);
	} finally {
		await browser.close();
		host?.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
