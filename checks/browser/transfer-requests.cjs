const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");

async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser();
	try {
		const base =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 740 },
			hasTouch: true,
		});
		const [a, b] = await Promise.all([ctx.newPage(), ctx.newPage()]);
		const errors = [];
		for (const page of [a, b])
			page.on("pageerror", (error) => errors.push(error.message));
		await Promise.all([a.goto(base), b.goto(base + "?company=H001")]);
		const pane = (p) => p.locator(".transfer-requests");
		const run = async (p, command) => {
			const code = p.locator("#company-code");
			await code.fill(command);
			await code.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		};
		async function accounts(p) {
			await run(p, "SE16H ACDOCA");
			return p.locator("#company-output table").innerText();
		}
		const initial = await Promise.all([accounts(a), accounts(b)]);
		async function write(p, ref, amount, payer, day = "2026-11-01") {
			const form = pane(p);
			await form.getByLabel("指図参照").fill(ref);
			await form.getByLabel("支払会社").selectOption(payer);
			await form.getByLabel("振替予定日").fill(day);
			await form.getByLabel("振替額（JPY）").fill(amount);
		}
		const send = (p) =>
			pane(p).getByRole("button", { name: "支払依頼を登録" }).press("Enter");
		await run(a, "F3266A 2026-11-01");
		let master = a.locator(".pool-register");
		await master.getByLabel("契約参照").fill("NOVEMBER");
		await master.getByRole("button", { name: "契約を登録" }).press("Enter");
		await master.getByText("NOVEMBER の契約条件を記録しました。").waitFor();
		await run(a, "F3265 2026-11-01");
		await a.getByRole("button", { name: /この案から手入力/ }).tap();
		await pane(a)
			.getByText(/NOVEMBER ／ 変更 1/)
			.waitFor();
		assert.equal(
			await pane(a).getByLabel("振替額（JPY）").inputValue(),
			"80000",
		);
		await run(b, "F0691");
		await pane(b).getByLabel("指図参照").fill("DRAFT");
		await write(a, "SW-11", "７５０００", "L001");
		await send(a);
		const receipt = (p) =>
			pane(p).getByRole("heading", { name: "支払依頼 PR-000001", exact: true });
		await receipt(a).waitFor();
		await pane(b).getByText("登録済みの依頼　1件").waitFor();
		assert.equal(await pane(b).getByLabel("指図参照").inputValue(), "DRAFT");
		assert.match(await pane(a).innerText(), /L001-JPY → H001-JPY　75,000円/);
		assert.match(await pane(a).innerText(), /L001 → H001　80,000円/);
		await a.reload();
		await receipt(a).waitFor();
		assert.ok(
			await pane(a).evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
		);
		await pane(a).getByRole("button", { name: "H001 の銀行明細を照会" }).tap();
		await a
			.getByRole("button", { name: "← 支払依頼 PR-000001 に戻る" })
			.waitFor();
		assert.equal(await a.locator("#company-select").inputValue(), "H001");
		await a
			.getByRole("button", { name: "← 支払依頼 PR-000001 に戻る" })
			.press("Enter");
		await receipt(a).waitFor();
		assert.equal(await a.locator("#company-select").inputValue(), "L001");
		await run(b, "F0691 PR-000001");
		await receipt(b).waitFor();
		await run(b, "F0691");
		await write(b, "SW-11", "75001", "L001");
		await send(b);
		await pane(b)
			.getByText(/別の内容が登録済み/)
			.waitFor();
		await pane(b).getByLabel("振替額（JPY）").fill("75000");
		await send(b);
		await receipt(b).waitFor();
		assert.match(await b.locator("#company-message").innerText(), /受付済み/);
		await Promise.all([run(a, "F0691"), run(b, "F0691")]);
		await Promise.all([
			write(a, "TOP-11", "35000", "H001"),
			write(b, "TOP-11", "35000", "H001"),
		]);
		await Promise.all([send(a), send(b)]);
		for (const p of [a, b])
			await pane(p)
				.getByRole("heading", { name: "支払依頼 PR-000002", exact: true })
				.waitFor();
		await run(b, "F0691");
		await pane(b).getByText("登録済みの依頼　2件").waitFor();
		for (const [amount, date, text] of [
			["0", "2026-11-01", "正の整数円"],
			["300", "2026-02-30", "YYYY-MM-DD"],
			["9223372036854775808", "2026-11-01", "正の整数円"],
		]) {
			await write(b, "BAD", amount, "H001", date);
			await send(b);
			await pane(b)
				.locator("[role=status]")
				.filter({ hasText: text })
				.waitFor();
		}
		// The receiver can read the same request; only the paying desk can release.
		await Promise.all([run(a, "F0691 PR-000002"), run(b, "F0691 PR-000002")]);
		const release = (p) => pane(p).locator(".transfer-release");
		await release(a)
			.getByText(/リリースは支払会社 H001/)
			.waitFor();
		assert.equal(await release(a).getByRole("button").count(), 0);
		const date = release(b).getByLabel("リリース日");
		const postRelease = release(b).getByRole("button", {
			name: "支払依頼をリリース",
		});
		await date.fill("1900-01-01");
		await postRelease.press("Enter");
		await release(b)
			.getByText(/リリース日は依頼登録日以降/)
			.waitFor();
		const asOf = release(a).getByLabel("処理状況の照会基準日");
		await asOf.fill("1900-01-01");
		await release(a)
			.getByText(/時点　登録前/)
			.waitFor();
		await asOf.fill("2026-11-01");
		await release(a)
			.getByText(/時点　Created/)
			.waitFor();
		await date.fill("2026-11-02");
		await postRelease.press("Enter");
		await release(a)
			.getByText("Released　リリース済み", { exact: true })
			.waitFor();
		await release(a)
			.getByText(/2026-11-01 時点　Created/)
			.waitFor();
		await asOf.fill("2026-11-02");
		await release(a)
			.getByText(/2026-11-02 時点　Released/)
			.waitFor();
		await b.reload();
		await release(b)
			.locator(".request-history li")
			.filter({ hasText: "2026-11-02" })
			.filter({ hasText: "H001 がリリース" })
			.waitFor();
		assert.equal(await release(b).getByRole("button").count(), 0);
		await run(b, "F0691");
		const filter = pane(b).getByLabel(/依頼の処理状況/);
		await filter.selectOption("Created");
		await pane(b).getByText("Created　1件", { exact: true }).waitFor();
		assert.equal(
			await pane(b)
				.getByRole("button", { name: /PR-000002/ })
				.count(),
			0,
		);
		await filter.selectOption("Released");
		await pane(b).getByText("Released　1件", { exact: true }).waitFor();
		await pane(b)
			.getByRole("button", { name: /PR-000002/ })
			.waitFor();
		// Recreate the pre-release storage format for the first request. The
		// upgrade may record a new release but cannot date the old registration.
		await a.evaluate(
			() =>
				new Promise((resolve, reject) => {
					const request = indexedDB.open("erp-lab-company-books");
					request.onsuccess = () => {
						const db = request.result;
						const tx = db.transaction("companies", "readwrite"),
							store = tx.objectStore("companies");
						const key = "payment-requests/L001-H001/JPY",
							get = store.get(key);
						get.onsuccess = () => {
							const rows = get.result;
							delete rows[0].createdOn;
							store.put(rows, key);
						};
						tx.oncomplete = () => {
							db.close();
							resolve();
						};
						tx.onabort = () => reject(tx.error);
					};
					request.onerror = () => reject(request.error);
				}),
		);
		const c = await ctx.newPage();
		await c.goto(base);
		await Promise.all([run(a, "F0691 PR-000001"), run(c, "F0691 PR-000001")]);
		for (const p of [a, c]) {
			await release(p)
				.getByText(/登録日が不明なため判定/)
				.waitFor();
			await release(p).getByLabel("リリース日").fill("2026-11-03");
		}
		await Promise.all(
			[a, c].map((p) =>
				release(p)
					.locator("form")
					.evaluate((form) => form.requestSubmit()),
			),
		);
		for (const p of [a, c])
			await release(p)
				.locator(".request-history li")
				.filter({ hasText: "2026-11-03" })
				.filter({ hasText: "L001 がリリース" })
				.waitFor();
		const events = await a.evaluate(
			() =>
				new Promise((resolve, reject) => {
					const request = indexedDB.open("erp-lab-company-books");
					request.onsuccess = () => {
						const db = request.result;
						const get = db
							.transaction("companies")
							.objectStore("companies")
							.get("payment-request-releases/L001-H001/JPY");
						get.onsuccess = () => {
							db.close();
							resolve(get.result);
						};
						get.onerror = () => reject(get.error);
					};
				}),
		);
		assert.deepEqual(events, [
			{ request: "PR-000002", company: "H001", day: "2026-11-02" },
			{ request: "PR-000001", company: "L001", day: "2026-11-03" },
		]);
		await release(a).getByLabel("処理状況の照会基準日").fill("2026-11-02");
		await release(a)
			.getByText(/登録日が不明なため判定/)
			.waitFor();
		await release(a).getByLabel("処理状況の照会基準日").fill("2026-11-03");
		await release(a)
			.getByText(/2026-11-03 時点　Released/)
			.waitFor();
		await c.close();
		assert.deepEqual(await Promise.all([accounts(a), accounts(b)]), initial);
		await run(a, "F3265 2026-11-01");
		await a.getByLabel("子口座の目標残高").fill("100000");
		await a.getByRole("button", { name: /振替案を計算/ }).press("Enter");
		await a.locator('[data-signed="0"]').waitFor();
		assert.equal(
			await a.getByRole("button", { name: /この案から手入力/ }).count(),
			0,
		);
		assert.deepEqual(errors, []);
		console.log(
			"Payment requests, payer-only release, key-date and legacy status, simultaneous release, status filters, bank links and unchanged journals passed at 320px.",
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
