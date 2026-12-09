const assert = require("node:assert/strict");
const path = require("node:path");
const { launchBrowser, serve } = require("./public.cjs");

async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const ctx = await browser.newContext({
			viewport: { width: 320, height: 780 },
		});
		const reader = await ctx.newPage(),
			clerk = await ctx.newPage();
		const errors = [];
		for (const p of [reader, clerk])
			p.on("pageerror", (e) => errors.push(e.message));
		const cmd = async (p, input) => {
			const field = p.locator("#company-code");
			await field.fill(input);
			await field.press("Enter");
			await p.locator('#company-shell[aria-busy="false"]').waitFor();
		};
		const desk = reader.locator("#company-output");
		await reader.goto(url + "?tcode=F5175");
		await cmd(reader, "F5175 2026-11-04 2026-11-01");
		await desk.getByText(/残高は未確認です/).waitFor();
		await clerk.goto(url);
		for (const [seq, day] of [
			[103, "2026-11-01"],
			[104, "2026-11-02"],
			[105, "2026-11-04"],
		]) {
			await cmd(clerk, "F1680");
			await clerk
				.getByLabel("架空の銀行明細 XML")
				.setInputFiles(
					path.join(
						__dirname,
						"../../cases/treasury/bank-balances",
						seq + ".xml",
					),
				);
			await clerk.locator("#bank-import-day").fill(day);
			await clerk.getByRole("button", { name: /内容を検査/ }).press("Enter");
			const register = clerk.getByRole("button", {
				name: "検査した明細を登録",
			});
			await clerk
				.locator("#company-message")
				.filter({ hasText: /検査完了/ })
				.waitFor();
			assert.match(
				await clerk.locator("#company-output").innerText(),
				seq === 104
					? /日末利用可能残高（CLAV）　0円/
					: /CLAV）の記載はありません/,
			);
			await register.press("Enter");
			await clerk
				.getByRole("button", { name: "登録した明細表を開く" })
				.waitFor();
			await desk
				.locator("select option", {
					hasText:
						seq === 103
							? "2026-10-31"
							: seq === 104
								? "2026-11-01"
								: "2026-11-03",
				})
				.waitFor({ state: "attached" });
		}
		const fig = (label) =>
			desk
				.locator(".bank-totals div")
				.filter({ has: reader.getByRole("link", { name: label, exact: true }) })
				.locator("dd");
		assert.match(await fig("銀行記帳残高").innerText(), /35,000円/);
		assert.match(await fig("起算日残高").innerText(), /100,000円/);
		assert.match(
			await fig("利用可能残高").innerText(),
			/^0円[\s\S]*CLAV で通知/,
		);
		assert.match(await desk.innerText(), /SW-31[\s\S]*RX-01/);
		await desk
			.getByRole("button", { name: "元の銀行明細表を照会" })
			.press("Enter");
		await desk.locator('[data-statement="L001-EOD-104"][open]').waitFor();
		assert.equal(await desk.locator("details[open]").count(), 1);
		await desk
			.getByRole("button", { name: "この期末日の三つの残高を見る" })
			.press("Enter");
		await desk.getByLabel("取込済みの日付").selectOption("2026-11-03");
		assert.match(
			await fig("利用可能残高").innerText(),
			/35,000円[\s\S]*起算日残高を転記/,
		);
		await reader.reload();
		assert.equal(
			await desk.getByLabel("いつの残高を調べるか").inputValue(),
			"2026-11-03",
		);
		await cmd(reader, "F5175 2026-11-01 2026-11-01");
		await desk.getByText(/指定日の明細は未着/).waitFor();
		assert.match(await fig("銀行記帳残高").innerText(), /20,000円/);
		await reader.goto(url + "?mode=guide&station=bank-balances");
		await reader
			.locator("#step-coach")
			.getByText(/通帳の残高|銀行が知らせる残高/)
			.first()
			.waitFor();
		const screen = reader.locator("#screen");
		await screen
			.getByText("そもそも、どうして残高が三つあるの？")
			.press("Enter");
		await screen
			.getByRole("link", { name: "起算日残高", exact: true })
			.press("Enter");
		await reader
			.getByRole("dialog")
			.getByText("Closing Value Date Balance", { exact: true })
			.first()
			.waitFor();
		await reader.keyboard.press("Escape");
		assert.equal(
			await reader.evaluate(() => document.activeElement.textContent),
			"起算日残高",
		);
		assert.equal(
			await reader.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			true,
		);
		assert.deepEqual(errors, []);
		console.log(
			"320px F5175: live imports in a second tab, bank-reported zero, copied balance, prior-statement value dates, cutoff, source drill-down, reload and keyboard guide verified.",
		);
	} finally {
		await browser.close();
		if (server) await new Promise((resolve) => server.close(resolve));
	}
}
main().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
