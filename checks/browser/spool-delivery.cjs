const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const host = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	try {
		const base =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" + host.address().port + "/erp-lab/play/academy.html";
		const context = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const ordinary = await context.newPage();
		const errors = [];
		const watch = (p) => p.on("pageerror", (err) => errors.push(err.message));
		watch(ordinary);
		await ordinary.goto(base + "?tcode=SP01");
		const link = ordinary.getByRole("link", {
			name: "保存済みの試算表で SP01 を体験する（別タブ）",
		});
		const pending = context.waitForEvent("page");
		await link.press("Enter");
		const p = await pending;
		watch(p);
		const screen = p.locator("#screen"),
			cmd = p.locator("#cmd"),
			feedback = p.locator("#feedback");
		const press = (root, name) =>
			root.getByRole("button", { name, exact: true }).press("Enter");
		const next = () => press(p.locator("#buttons"), "次の作業へ　↵");
		const answer = async (a) => {
			await cmd.fill(a);
			await cmd.press("Enter");
		};
		const row = (ref) => screen.locator('[data-print-ref="' + ref + '"]');
		assert.equal(
			new URL(p.url()).searchParams.get("station"),
			"spool-delivery",
		);
		const primer = screen.getByText(
			"そもそも、帳票があるのに紙が届かないのはなぜ？",
			{ exact: true },
		);
		await primer.press("Enter");
		const dictionary = screen.getByRole("link", {
			name: "出力依頼",
			exact: true,
		});
		await dictionary.press("Enter");
		await p
			.locator("#term-content")
			.getByText("output request", { exact: true })
			.first()
			.waitFor();
		await p.keyboard.press("Escape");
		assert(await dictionary.evaluate((el) => el === document.activeElement));
		await screen
			.getByText("保存した試算表を開く", { exact: true })
			.press("Enter");
		await screen
			.getByRole("region", { name: "帳票 8000000101 の勘定別残高" })
			.getByText(/1000 預金　借方残高 99,400円/)
			.waitFor();
		await answer("INSPECT 8000000101 99400 0");
		await next();
		const send = async (device, copies, ref) => {
			await screen
				.getByRole("combobox", { name: "出力装置", exact: true })
				.selectOption(device);
			await screen.getByLabel("依頼部数", { exact: true }).fill(copies);
			await screen.getByLabel("依頼参照", { exact: true }).fill(ref);
			await press(screen, "この帳票の出力を依頼");
		};
		await send("WH01", "2", "SHIP01");
		await next();
		await press(row("SHIP01"), "仮想ホストに引き渡す");
		await next();
		await answer("2");
		await feedback.getByText(/だれが何を受け付けた/).waitFor();
		await answer("UNKNOWN");
		await next();
		await p.reload();
		await row("SHIP01").getByText("Complete", { exact: true }).waitFor();
		await row("SHIP01").getByLabel("受領票番号").fill("WH-17");
		await press(row("SHIP01"), "現場の受領票を記録");
		await next();
		await send("FI01", "1", "FILE01");
		await next();
		await press(row("FILE01"), "仮想ホストに引き渡す");
		await next();
		await row("FILE01").getByText("Printing", { exact: true }).waitFor();
		await press(row("FILE01"), "仮想装置から完了応答を返す");
		await next();
		assert.match(await row("SHIP01").innerText(), /受領票で確認 1 部/);
		assert.match(await row("FILE01").innerText(), /装置から処理完了の応答/);
		assert(
			await p.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await answer("HANDOVER 2 3 1 99400");
		await press(p.locator("#buttons"), "当番の結果を見る　↵");
		await p
			.locator("#receipt-seal")
			.getByText("当番修了", { exact: true })
			.waitFor();
		await press(p.locator("#buttons"), "この当番をもう一度練習");
		await screen
			.getByText("出力依頼は0件です。帳票は保存されています。", { exact: true })
			.waitFor();
		await ordinary.reload();
		await ordinary
			.getByRole("link", {
				name: "保存済みの試算表で SP01 を体験する（別タブ）",
			})
			.waitFor();
		assert.deepEqual(errors, []);
		console.log(
			"SP01 novice route passed: live glossary, saved trial balance, two delivery paths, human receipt, reload, isolated practice and keyboard handover at 320px.",
		);
	} finally {
		await browser.close();
		if (host) await new Promise((done) => host.close(done));
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
