const assert = require("node:assert/strict");
const { serve, launchBrowser } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser();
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
			errors = [];
		for (const p of [a, b]) p.on("pageerror", (e) => errors.push(e.message));
		await Promise.all([
			a.goto(url + "?tcode=SE09"),
			b.goto(url + "?company=H001"),
		]);
		async function run(p, command) {
			await p.locator("#company-tool h2").waitFor();
			const input = p.locator("#company-code");
			await input.fill(command);
			await input.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const desk = (p) => p.locator(".transport-desk");
		const press = (p, name) =>
			desk(p).getByRole("button", { name, exact: true }).press("Enter");
		const status = (p, pattern) =>
			desk(p).getByRole("status").filter({ hasText: pattern }).waitFor();
		const choose = (p, id) =>
			desk(p).getByLabel("移送依頼", { exact: true }).selectOption(id);
		async function newRequest(p, title, owner, id) {
			await desk(p).getByLabel("依頼の説明").fill(title);
			await desk(p).getByLabel("依頼と最初のタスクの担当者").fill(owner);
			await press(p, "依頼を作成");
			await status(p, new RegExp(id + ".*作成"));
		}
		const record = async (p, obj) => {
			await desk(p).getByLabel("変更したオブジェクト").selectOption(obj);
			await press(p, "変更をタスクに記録");
		};
		const first = "DEVK910000",
			second = "DEVK910003";
		await desk(a).getByLabel("依頼の説明").waitFor();
		assert.equal(
			await a.locator("#company-tool h2").innerText(),
			"SE09　移送オーガナイザ",
		);
		await run(b, "STMS QAS");
		await desk(b)
			.getByText(/QAS に届いた依頼はまだありません/)
			.waitFor();
		await newRequest(a, "証憑の帳票", "AO", first);
		await press(a, "親の依頼をリリース");
		await status(a, /未リリースの子/);
		await record(a, "ZFI_SOURCE_LIST");
		await status(a, /変更を記録/);
		await desk(a)
			.getByText("別の担当者のタスクを追加", { exact: true })
			.press("Enter");
		await desk(a).getByLabel("追加する担当者").fill("MIKI");
		await press(a, "タスクを追加");
		await status(a, /タスクを追加しました/);
		await press(a, "このタスクをリリース");
		await status(a, /子タスクをリリース/);
		await press(a, "親の依頼をリリース");
		await status(a, /未リリースの子/);
		await run(a, "SE10 " + first);
		await press(a, "このタスクをリリース");
		await status(a, /子タスクをリリース/);
		await newRequest(a, "項目定義", "KEI", second);
		await record(a, "ZFI_SOURCE_LIST");
		await status(a, /DEVK910000 の DEVK910001 に記録済み/);
		await record(a, "ZFI_SOURCE_REF");
		await status(a, /変更を記録/);
		await choose(a, first);
		await press(a, "親の依頼をリリース");
		await status(a, /QAS のキューに追加/);
		await run(b, "STMS QAS DEVK999999");
		await status(b, /DEVK999999 はこの一覧にありません/);
		assert.equal(
			await desk(b)
				.getByRole("button", { name: "選んだ依頼を取り込む" })
				.count(),
			0,
		);
		await choose(b, first);
		await press(b, "選んだ依頼を取り込む");
		await press(b, "QAS への取り込みを確定");
		await status(b, /履歴を確認/);
		await desk(b)
			.getByRole("heading", { name: /第1回.*0008/ })
			.waitFor();
		await press(b, "帳票を実行");
		await status(b, /有効な帳票がありません/);
		await choose(a, second);
		await press(a, "このタスクをリリース");
		await status(a, /子タスクをリリース/);
		await press(a, "親の依頼をリリース");
		await status(a, /QAS のキューに追加/);
		await choose(b, second);
		await press(b, "選んだ依頼を取り込む");
		await press(b, "QAS への取り込みを確定");
		await status(b, /履歴を確認/);
		await desk(b)
			.getByRole("heading", { name: /第1回.*0000/ })
			.waitFor();
		await run(a, "STMS QAS " + first);
		await choose(b, first);
		// Both tabs confirm the very same pending reimport of the report.
		const both = [a, b];
		const captured = await Promise.all(
			both.map((p) =>
				p.locator("#transport-import").getAttribute("data-previous"),
			),
		);
		assert.deepEqual(captured, ["1", "1"]);
		await Promise.all(both.map((p) => press(p, "選んだ依頼を再取り込み")));
		await Promise.all(
			both.map((p) =>
				desk(p)
					.getByRole("button", { name: "QAS への取り込みを確定" })
					.evaluate((el) => el.click()),
			),
		);
		for (const p of both) {
			await desk(p)
				.getByRole("heading", { name: /第2回.*0004/ })
				.waitFor();
			assert.equal(await desk(p).locator(".transport-log").count(), 2);
			assert.match(
				await desk(p).locator(".transport-log").first().innerText(),
				/DE の見出し/,
			);
			await press(p, "帳票を実行");
			await status(p, /CAPITAL.*2 明細.*合計 0 円/);
			const grid = desk(p).locator("table");
			assert.match(
				await grid.innerText(),
				p === a ? /L001[\s\S]*100000/ : /H001[\s\S]*30000/,
			);
			assert.ok(
				await p.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
		}
		await b.reload();
		await desk(b)
			.getByRole("heading", { name: /DEVK910000.*第2回.*0004/ })
			.waitFor();
		await run(a, "POST 2026-07-31 TRANFEE expense 700");
		await a
			.locator("#company-message")
			.filter({ hasText: /登録しました.*TRANFEE/ })
			.waitFor();
		await run(a, "STMS QAS " + first);
		await desk(a).getByLabel("教材伝票ID").fill("TRANFEE");
		await press(a, "帳票を実行");
		await status(a, /TRANFEE.*2 明細.*合計 0 円/);
		assert.match(await desk(a).locator("table").innerText(), /700/);
		await desk(b).getByLabel("教材伝票ID").fill("TRANFEE");
		await press(b, "帳票を実行");
		await status(b, /H001 の帳簿に.*ありません/);
		const guided = await ctx.newPage();
		await guided.goto(url + "?mode=guide&station=transport-organizer");
		const [extra] = await Promise.all([
			ctx.waitForEvent("page"),
			guided
				.getByRole("link", { name: "通常業務で移送依頼を作る（別タブ）" })
				.press("Enter"),
		]);
		await desk(extra).getByLabel("依頼の説明").waitFor();
		assert.match(await extra.locator("#company-tool h2").innerText(), /SE09/);
		assert.equal(
			new URL(guided.url()).searchParams.get("station"),
			"transport-organizer",
		);
		await extra.close();
		await guided.close();
		assert.deepEqual(errors, []);
		console.log(
			"DEV tasks, request locks, releases via SE09 and SE10, QAS queue, immutable RC 8/0/4 import history, competing reimports, real two-company acceptance report, reload and keyboard at 320px passed.",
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
