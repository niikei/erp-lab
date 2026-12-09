const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	try {
		const url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const a = await ctx.newPage(),
			b = await ctx.newPage(),
			hq = await ctx.newPage(),
			errors = [];
		for (const p of [a, b, hq])
			p.on("pageerror", (e) => errors.push(e.message));
		await Promise.all([
			a.goto(url),
			b.goto(url),
			hq.goto(url + "?company=H001"),
		]);
		async function run(p, cmd) {
			const field = p.locator("#company-code");
			await field.fill(cmd);
			await field.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const press = (p, name) =>
			p.getByRole("button", { name, exact: true }).press("Enter");
		const text = (p, pattern) =>
			p
				.locator(".scheduler-desk > [role=status]")
				.filter({ hasText: pattern })
				.waitFor();
		const list = (p) => p.locator(".job-monitor details");
		async function controls(p) {
			const d = p.locator(".scheduler-control");
			if (!(await d.evaluate((el) => el.open)))
				await d.locator("summary").press("Enter");
		}
		async function define(name, first, second) {
			await a.getByLabel("ジョブ名", { exact: true }).fill(name);
			await a.getByLabel("ステップ 01 のプログラム").selectOption(first);
			await a.getByLabel("ステップ 02 のプログラム").selectOption(second);
			await press(a, "定義を保存");
		}
		await run(b, "SM37 MORNING");
		await run(a, "SM36");
		await define("MORNING", "ZFI_CLOSED", "ZFI_TRIAL");
		await text(a, /80000001/);
		await list(b).filter({ hasText: "Planned" }).waitFor();
		await a.getByLabel("開始日時（JST）").fill("2026-07-30T07:00");
		await press(a, "開始条件を確定してリリース");
		await text(a, /教材時計以降/);
		await a.getByLabel("開始日時（JST）").fill("2026-08-01T07:00");
		await press(a, "開始条件を確定してリリース");
		await text(a, /80000001.*Released/);
		await define("MORNING", "ZFI_TRIAL", "");
		await text(a, /80000002/);
		await a.getByLabel("開始日時（JST）").fill("2026-08-01T07:00");
		await press(a, "開始条件を確定してリリース");
		await text(a, /80000002.*Released/);
		await controls(b);
		await b.getByLabel("進める日時（JST）").fill("2026-08-01T06:59");
		await press(b, "教材時計を進めて実行");
		await text(b, /今回の実行 0 件/);
		assert.equal(await list(b).filter({ hasText: "Released" }).count(), 2);
		await run(a, "POST 2026-07-31 FEE238 expense 600");
		await a.locator("#company-message").filter({ hasText: "FEE238" }).waitFor();
		await run(a, "SM36");
		for (const p of [a, b])
			await p.getByLabel("進める日時（JST）").fill("2026-08-01T07:07");
		await Promise.all(
			[a, b].map((p) =>
				p
					.getByRole("button", { name: "教材時計を進めて実行", exact: true })
					.evaluate((btn) => btn.click()),
			),
		);
		const finished = list(b).filter({ hasText: /80000002/ }),
			failed = list(b).filter({ hasText: /80000001/ });
		await finished.locator("summary").filter({ hasText: "Finished" }).waitFor();
		await failed.locator("summary").press("Enter");
		assert.match(await failed.innerText(), /締め伝票がありません/);
		assert.equal(await failed.locator("table").count(), 0);
		await finished.locator("summary").press("Enter");
		assert.match(
			await finished.innerText(),
			/開始予定 2026-08-01T07:00.*実行 2026-08-01T07:07/,
		);
		const bank = finished.locator("tr").filter({ hasText: /^1000/ });
		assert.match(await bank.innerText(), /99400/);
		const printed = await finished.locator("table").innerText();
		await run(a, "POST 2026-07-31 FEE239 expense 300");
		await a.locator("#company-message").filter({ hasText: "FEE239" }).waitFor();
		await b.reload();
		await list(b).filter({ hasText: "80000002" }).waitFor();
		await run(b, "SM37 80000002");
		await list(b).locator("summary").press("Enter");
		assert.equal(await list(b).locator("table").innerText(), printed);
		await press(list(b), "SP01 で帳票 8000000201 を開く");
		await b.locator(".spool-desk table").waitFor();
		assert.equal(await b.locator(".spool-desk table").innerText(), printed);
		await b.reload();
		await b.locator(".spool-desk table").waitFor();
		assert.equal(await b.locator(".spool-desk table").innerText(), printed);
		const spool = (p) => p.locator(".spool-desk"),
			item = (p, ref) => spool(p).locator('[data-print-ref="' + ref + '"]');
		await run(a, "SP01 8000000201");
		await spool(a)
			.getByText("出力依頼は0件です。帳票は保存されています。")
			.waitFor();
		async function printing(p, device, copies, reference) {
			await spool(p)
				.getByRole("combobox", { name: "出力装置", exact: true })
				.selectOption(device);
			await spool(p).getByLabel("依頼部数", { exact: true }).fill(copies);
			await spool(p).getByLabel("依頼参照", { exact: true }).fill(reference);
		}
		for (const p of [a, b]) await printing(p, "WH01", "2", "WH-AM");
		await Promise.all(
			[a, b].map((p) => press(spool(p), "この帳票の出力を依頼")),
		);
		for (const p of [a, b])
			await item(p, "WH-AM").getByText("Waiting", { exact: true }).waitFor();
		assert.equal(await spool(a).locator("[data-print-ref]").count(), 1);
		await spool(b).getByLabel("依頼部数", { exact: true }).fill("3");
		await press(spool(b), "この帳票の出力を依頼");
		await spool(b)
			.getByText(/別の装置または部数/)
			.waitFor();
		await press(item(a, "WH-AM"), "仮想ホストに引き渡す");
		await item(b, "WH-AM").getByText("Complete", { exact: true }).waitFor();
		await item(b, "WH-AM").getByLabel("受領票番号").fill("TICKET-07");
		await item(b, "WH-AM").getByLabel("今回受け取った部数").fill("3");
		await press(item(b, "WH-AM"), "現場の受領票を記録");
		await spool(b)
			.getByText(/範囲内で新たに/)
			.waitFor();
		await item(b, "WH-AM").getByLabel("今回受け取った部数").fill("1");
		await press(item(b, "WH-AM"), "現場の受領票を記録");
		await item(a, "WH-AM")
			.getByText("依頼 2 部 ／ 受領票で確認 1 部", { exact: true })
			.waitFor();
		await press(item(b, "WH-AM"), "現場の受領票を記録");
		await spool(b)
			.getByText("同じ参照で登録済みです。", { exact: true })
			.waitFor();
		assert.equal(await item(a, "WH-AM").locator("li").count(), 3);
		await printing(a, "FI01", "1", "FIN-AM");
		await press(spool(a), "この帳票の出力を依頼");
		await press(item(a, "FIN-AM"), "仮想ホストに引き渡す");
		await item(b, "FIN-AM").getByText("Printing", { exact: true }).waitFor();
		await press(item(b, "FIN-AM"), "仮想装置から紙詰まりを報告");
		await item(a, "FIN-AM").getByText("Error", { exact: true }).waitFor();
		assert.equal(await spool(a).locator("table").innerText(), printed);
		assert(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await b.reload();
		await item(b, "FIN-AM").getByText("Error", { exact: true }).waitFor();
		await item(b, "WH-AM")
			.getByText("依頼 2 部 ／ 受領票で確認 1 部", { exact: true })
			.waitFor();
		await run(hq, "F1240");
		await controls(hq);
		await hq.getByLabel("ジョブ名", { exact: true }).fill("HQ-TRIAL");
		await hq.getByLabel("開始日時（JST）").fill("2026-08-02T08:00");
		await press(hq, "スケジュールを登録");
		await text(hq, /80000003/);
		const app = hq.locator(".application-run").filter({ hasText: "HQ-TRIAL" });
		await app.getByText(/80000003.*Scheduled/).waitFor();
		await hq.getByLabel("進める日時（JST）").fill("2026-08-02T08:00");
		await press(hq, "教材時計を進めて実行");
		await text(hq, /今回の実行 1 件/);
		await press(app, "結果を読む");
		assert.match(
			await app.locator("tr").filter({ hasText: /^1000/ }).innerText(),
			/30000/,
		);
		assert(
			!/MORNING/.test(
				await hq
					.locator(".application-run")
					.allTextContents()
					.then((x) => x.join(" ")),
			),
		);
		await hq.getByLabel("ジョブ名", { exact: true }).fill("HQ-NOW");
		await hq.getByLabel("開始条件", { exact: true }).selectOption("immediate");
		await press(hq, "スケジュールを登録");
		await text(hq, /80000004/);
		await hq
			.locator(".application-run")
			.filter({ hasText: /HQ-NOW.*Finished/ })
			.waitFor();
		assert.equal(
			await hq.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		await run(a, "SM36");
		await a.getByLabel("ジョブ名", { exact: true }).fill("PARTIAL");
		await a.getByLabel("保存済みバリアント").selectOption("2026-07-31");
		assert.equal(await a.getByLabel("帳票の基準日").inputValue(), "2026-07-31");
		await a.getByLabel("ステップ 02 のプログラム").selectOption("ZFI_CLOSED");
		await press(a, "定義を保存");
		await text(a, /80000005/);
		await a.getByLabel("開始条件", { exact: true }).selectOption("immediate");
		await press(a, "開始条件を確定してリリース");
		await text(a, /80000005.*Canceled/);
		await run(a, "SP01 8000000501");
		await a.locator(".spool-desk table").waitFor();
		assert.match(await a.locator(".spool-desk").innerText(), /99,100円/);
		assert(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await run(a, "SE16H BKPF");
		assert.equal(await a.locator("#company-output tbody tr").count(), 3);
		await run(a, "POST 2026-07-31 CLOSE238 close");
		await a
			.locator("#company-message")
			.filter({ hasText: /登録しました.*CLOSE238/ })
			.waitFor();
		await run(a, "SM36");
		await define("CLOSED-OK", "ZFI_CLOSED", "ZFI_TRIAL");
		await text(a, /80000006/);
		await a.getByLabel("開始条件", { exact: true }).selectOption("immediate");
		await press(a, "開始条件を確定してリリース");
		await text(a, /80000006.*Finished/);
		await run(b, "SM37 80000006");
		await list(b).locator("summary").press("Enter");
		assert.match(await list(b).innerText(), /締め伝票 CLOSE238 を確認/);
		await press(list(b), "SP01 で帳票 8000000602 を開く");
		assert.match(await b.locator(".spool-desk table").innerText(), /99100/);
		await run(
			hq,
			"POST 2026-07-31 INV238 ar-invoice AO SRC-238 2026-07-31 2026-08-31 12000",
		);
		await hq
			.locator("#company-message")
			.filter({ hasText: /登録しました.*INV238/ })
			.waitFor();
		await run(hq, "F1240");
		await controls(hq);
		await hq.getByLabel("ジョブ名", { exact: true }).fill("HQ-OPEN");
		await hq.getByLabel("ジョブテンプレート").selectOption("ZFI_OPEN");
		await hq.getByLabel("開始条件", { exact: true }).selectOption("immediate");
		await press(hq, "スケジュールを登録");
		await text(hq, /80000007/);
		const openRun = hq
			.locator(".application-run")
			.filter({ hasText: /HQ-OPEN.*Finished/ });
		await press(openRun, "結果を読む");
		assert.match(
			await openRun.locator("tr").filter({ hasText: "INV238" }).innerText(),
			/12000/,
		);
		assert.deepEqual(errors, []);
		console.log(
			"SM36 / SM37 and F1240 passed: same-name jobs, scheduled and immediate dispatch, concurrent clock ticks, failed first step, immutable spool, separate company books, 320px and reload.",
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
