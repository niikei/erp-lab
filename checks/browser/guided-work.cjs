const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");

async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage({
			viewport: { width: 320, height: 780 },
		});
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		const url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		await page.goto(url);
		const gate = page.getByRole("button", { name: "Open the page" });
		if (await gate.isVisible()) await gate.click();
		const byId = (id) => page.locator("#" + id);
		const press = (name, root = page) =>
			root.getByRole("button", { name, exact: true }).press("Enter");
		const directory = byId("guide-directory");
		await press("この工場で何をするの？");
		const visit = directory.locator("details").filter({
			has: page.getByText("そもそも ERP って何？　車輪が届くまで", {
				exact: true,
			}),
		});
		await visit.locator("summary").press("Enter");
		const result = visit.locator("[aria-live]");
		await press("4月2日　注文した日を見る", visit);
		assert.match(
			await result.innerText(),
			/頼んだ車輪　24 個　／　受け取った車輪　0 個/,
		);
		await press("4月4日　荷受けした日を見る", visit);
		assert.match(await result.innerText(), /受け取った車輪　24 個/);
		assert.match(await result.innerText(), /請求書に載った数（0 個）/);
		const definition = visit.getByRole("link", {
			name: "ERP の英語名と用例を読む",
		});
		await definition.press("Enter");
		assert.match(
			await page.getByRole("dialog").innerText(),
			/Enterprise Resource Planning/,
		);
		await page.keyboard.press("Escape");
		assert(
			await definition.evaluate((link) => link === document.activeElement),
		);
		await press("4月2日　注文した日を見る", visit);
		assert.match(await result.innerText(), /受け取った車輪　0 個/);
		await press("この工場でひと月働いてみる", visit);
		assert.equal(new URL(page.url()).searchParams.get("station"), "month-one");
		await byId("nav-guide").press("Enter");
		const intro = directory.locator("details").filter({
			has: page.getByText("SM37 って何？　倉庫からの問い合わせ", {
				exact: true,
			}),
		});
		await intro.locator("summary").press("Enter");
		const screenCode = intro.getByLabel("メモの画面コード");
		await screenCode.fill("00224101");
		await screenCode.press("Enter");
		assert.match(await intro.innerText(), /一覧の中で仕事を探す/);
		await screenCode.fill("/nsm37");
		await screenCode.press("Enter");
		const filter = intro.getByRole("searchbox");
		await filter.fill("00224101");
		const hit = intro.locator(".job-monitor details");
		assert.equal(await hit.count(), 1);
		await hit.locator("summary").press("Enter");
		assert.match(await hit.innerText(), /22:41:16/);
		const receipt = intro.getByLabel("出力した入庫一覧の参照番号");
		await receipt.fill("00224101");
		await receipt.press("Enter");
		assert.match(await intro.innerText(), /すぐ前を見て/);
		await receipt.fill("GR-63");
		await receipt.press("Enter");
		assert.match(
			await intro.innerText(),
			/GR-63 の入庫一覧は 22:41:16 に出力を終えました/,
		);
		const ordinaryLink = intro.getByRole("link", {
			name: "通常業務の SM37 で自分でも探す（別タブ）",
		});
		const opened = page.context().waitForEvent("page");
		await ordinaryLink.press("Enter");
		const ordinary = await opened;
		const ordinaryJobs = ordinary.locator("#company-output .job-monitor");
		await ordinaryJobs.getByRole("searchbox").fill("00224101");
		await ordinaryJobs.locator("summary").press("Enter");
		assert.match(await ordinaryJobs.innerText(), /GR-63　入庫一覧の出力終了/);
		await ordinary.close();
		await intro.locator("summary").first().press("Enter");
		const shift = directory.getByText("運用の席で、朝の帳票を探す", {
			exact: true,
		});
		await shift.press("Enter");
		await press("すぐに同じ帳票をもう一枚作る");
		assert.match(await directory.innerText(), /すでにできていて/);
		await press("予定していた処理の記録を見る");
		assert.match(await directory.innerText(), /その記録をログと呼びます/);
		await press("前の晩から当直を体験する");
		await byId("step-coach")
			.getByText(/Background Job/)
			.first()
			.waitFor();
		assert.equal(
			new URL(page.url()).searchParams.get("station"),
			"job-scheduling",
		);
		await byId("nav-guide").press("Enter");
		await byId("guide-welcome").waitFor();
		assert.equal(
			await page.evaluate(() => document.activeElement.id),
			"guide-welcome",
		);
		await press("まだ分からない");
		assert.match(await directory.innerText(), /残りは400円/);
		await press("600円増えた");
		assert.match(await directory.innerText(), /工場の立場/);
		await press("600円減った");
		assert.match(await directory.innerText(), /一枚に記録/);
		await directory
			.getByText("ERP・SAP・FI・BASIS って何？", { exact: true })
			.press("Enter");
		assert.match(await directory.innerText(), /Financial Accounting/);
		await press("銀行通知を見て仕訳を作る");
		assert.equal(
			await page.evaluate(() => document.activeElement.id),
			"wb-title",
		);
		const catalog = await byId("catalog").evaluate((e) =>
			JSON.parse(e.textContent),
		);
		await page.getByLabel("分野", { exact: true }).selectOption("all");
		const choices = await directory
			.locator("[data-guide-track]")
			.evaluateAll((nodes) => nodes.map((n) => n.dataset.guideTrack));
		assert.equal(choices.length, new Set(choices).size);
		for (const id of Object.keys(catalog.cases))
			assert(choices.includes(id), id);
		const search = byId("guide-search");
		for (const app of catalog.dictionary.apps) {
			await search.fill(app.key);
			assert(
				await directory
					.getByRole("button", {
						name: "資料　" + app.key.toUpperCase() + "　" + app.english,
						exact: true,
					})
					.count(),
				app.key,
			);
		}
		await search.fill("F1240");
		await press("資料　F1240　Application Jobs", directory);
		await page.getByRole("dialog").waitFor();
		await page.keyboard.press("Escape");
		assert.match(
			await page.evaluate(() => document.activeElement.textContent),
			/F1240/,
		);
		await search.fill("");
		await directory.locator("[data-guide-track=month-one]").press("Enter");
		const coach = byId("step-coach"),
			preview = coach.locator(".guide-preview");
		const fields = coach.locator("form input");
		await page.waitForFunction(
			() =>
				JSON.parse(localStorage.getItem("erp-lab-academy-2"))?.records[
					"month-one"
				],
		);
		const record = () =>
			page.evaluate(
				() =>
					JSON.parse(localStorage.getItem("erp-lab-academy-2")).records[
						"month-one"
					],
			);
		const next = async () => {
			await page.locator("#buttons button").first().press("Enter");
		};
		assert.match(await coach.innerText(), /出資者/);
		await fields.nth(0).fill("capital");
		await fields.nth(1).fill("3");
		await press("入力した内容を試算", coach);
		assert.match(await preview.innerText(), /入金額を証憑/);
		assert.equal((await record()).i, 0);
		const c = catalog.cases["month-one"];
		for (const [i, line] of c.events.entries()) {
			const [, , verb, ...args] = line.split(/\s+/);
			const code = { po: "ME21N", receive: "MIGO", bill: "MIRO" }[verb] || verb;
			await fields.first().fill(code);
			for (const [j, arg] of args.entries()) await fields.nth(j + 1).fill(arg);
			await press("入力した内容を試算", coach);
			assert.match(await preview.innerText(), /試算　元帳/, line);
			if (verb === "po")
				assert.match(await preview.innerText(), /元帳 0 行 ／ 入出庫 0 行/);
			if (verb === "receive")
				assert.match(await preview.innerText(), /入出庫 [1-9]/);
			assert.equal((await record()).i, i);
			await press("この内容で実行", coach);
			await next();
			if (i === 0) {
				await page.reload();
				await fields.first().waitFor();
				assert.match(await coach.innerText(), /発注は/);
			}
		}
		async function answer(value) {
			await byId("cmd").fill(value);
			await byId("cmd").press("Enter");
			await next();
		}
		await answer("REPORT " + c.dispatch.date + " " + c.dispatch.report);
		await answer(c.dispatch.answer);
		assert.match(await byId("ticket").innerText(), /完了/);
		await page.keyboard.press("Escape");
		await directory.waitFor();
		assert.equal(
			await page.evaluate(() => document.activeElement.id),
			"guide-search",
		);
		await page.goto(url + "?mode=guide&station=process-monitor");
		await byId("screen")
			.getByRole("button", { name: "qas-b_QAS_01 を SM50 で照会" })
			.press("Enter");
		await page.getByLabel("種別", { exact: true }).selectOption("BTC");
		const wp = byId("screen").getByText(/qas-b_QAS_01.*No. 1.*BTC.*Running/);
		await wp.press("Enter");
		assert.match(await byId("screen").innerText(), /BATCH_FI.*ZFI_MONTH_END/);
		await page
			.getByLabel("観測時刻（UTC）", { exact: true })
			.selectOption("08:42:00");
		assert.match(await byId("screen").innerText(), /No. 1.*Waiting/);
		await page.goto(url + "?mode=guide&station=application-jobs");
		await byId("screen")
			.getByLabel("実行状態", { exact: true })
			.selectOption("Canceled");
		await press("ログを読む", byId("screen"));
		assert.match(await byId("screen").innerText(), /出力先を開けなかった/);
		assert.equal(
			await byId("screen").getByRole("button", { name: "結果を読む" }).count(),
			0,
		);
		await answer("AJ-0742");
		const run = byId("screen")
			.locator(".application-run")
			.filter({ hasText: "AJ-0744" });
		await press("結果を読む", run);
		assert.match(await run.innerText(), /99,400 JPY/);
		await answer("AJ-0744 99400");
		await byId("nav-system").press("Enter");
		await byId("company-code").fill("F1240");
		await byId("company-code").press("Enter");
		await byId("company-output").locator(".application-run").first().waitFor();
		assert.equal(
			await byId("company-output").locator(".application-run").count(),
			4,
		);
		assert.deepEqual(errors, []);
		console.log(
			choices.length +
				" guided stations, " +
				catalog.dictionary.apps.length +
				" searchable SAP entries, 320px novice introduction, manufacturing postings, two BASIS observations and F1240 results passed.",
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
