const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
const { observePolicy, checkDocumentPolicy } = require("./document-policy.cjs");

async function main() {
	const server = process.env.ERP_LAB_SITE ? null : await serve();
	const site =
		process.env.ERP_LAB_SITE ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/";
	const browser = await launchBrowser();
	try {
		for (const mobile of [false, true]) {
			const context = await browser.newContext({
				viewport: { width: mobile ? 360 : 1050, height: 800 },
				hasTouch: mobile,
				isMobile: mobile,
				reducedMotion: "reduce",
			});
			const violations = await observePolicy(context),
				page = await context.newPage(),
				errors = [];
			page.on("pageerror", (e) => errors.push(e.message));
			await page.goto(new URL("code-desk/", site).href);
			await checkDocumentPolicy(page, true);
			const start = page.locator("#start"),
				answer = page.locator("#answer"),
				choices = page.locator("#choices");
			await page.clock.install();
			await page.clock.pauseAt(new Date(Date.now() + 1000));
			if (mobile) await start.tap();
			else await start.press("Enter");
			assert.match(await page.locator("#question").innerText(), /BKPF-BUDAT/);
			assert.equal(await page.locator("input[value=delay]").isChecked(), true);
			await answer.fill("post");
			await answer.press("F2");
			assert.equal(await page.locator("input[value=never]").isChecked(), true);
			await answer.press("F2");
			assert.equal(await choices.isVisible(), true);
			await answer.press("F2");
			assert.equal(
				await answer.evaluate((node) => node === document.activeElement),
				true,
			);

			await page.clock.runFor(1999);
			assert.equal(await choices.isVisible(), false);
			await page.clock.runFor(1);
			assert.equal(await choices.isVisible(), true);
			await page.locator("input[value=never]").check();
			assert.equal(await choices.isVisible(), false);
			await page.locator("input[value=now]").check();
			assert.equal(await choices.isVisible(), true);
			assert.equal(await answer.inputValue(), "post");
			if (mobile)
				await choices
					.getByRole("button", { name: "Posting Date", exact: true })
					.tap();
			else {
				await answer.fill("posting date in the document");
				await answer.press("Enter");
			}
			assert.equal(
				await page.locator("#feedback").getAttribute("data-result"),
				"hit",
			);
			await page.clock.runFor(1100);
			assert.match(
				await page.locator("#topic").innerText(),
				/購買・製造.*English name/,
			);
			await page.locator("input[value=delay]").check();
			assert.equal(await choices.isVisible(), false);
			const kinds = new Set();
			for (let n = 1; n < 8; n++) {
				const card = await page.evaluate(() => {
					const prompt = document
						.getElementById("question")
						.getAttribute("aria-label");
					const topic = document.getElementById("topic").textContent;
					return dispatchCards.find(
						(c) =>
							c.question === prompt &&
							(!c.context || topic.includes(c.context)),
					);
				});
				kinds.add(card.kind);
				await answer.fill(n === 1 ? "fixture-miss" : card.answer.toLowerCase());
				await answer.press("Enter");
				await page.clock.runFor(n === 1 ? 2200 : 1100);
			}
			assert.deepEqual(
				[...kinds].sort(),
				["English name", "Field", "T-code", "Table", "判断"].sort(),
			);
			assert.match(await page.locator("#total").innerText(), /7 ／ 8/);
			assert.equal(await page.locator("#log li").count(), 8);
			assert.equal(
				await page.locator("#log li").filter({ hasText: "要復習" }).count(),
				1,
			);
			await page.locator("#again").press("Enter");
			assert.equal(await page.locator("#progress").getAttribute("value"), "0");
			assert.equal(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
				true,
			);
			assert.deepEqual(errors, []);
			assert.deepEqual(violations, []);
			await context.close();
		}
		console.log(
			"Code Desk passed on desktop and touch, including the 2 s boundary, aliases, live hint changes and eight-question rounds.",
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
