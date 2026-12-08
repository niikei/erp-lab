// Play exclusively through the keyboard. Derive the answers from visible vouchers.
const assert = require("node:assert/strict");
const { serve, launchBrowser } = require("./public.cjs");
const { observePolicy, checkDocumentPolicy } = require("./document-policy.cjs");
async function play(page, url, seed, retry, dictionaries) {
	await page.goto(url + "?shift=" + seed);
	if (retry) {
		await checkDocumentPolicy(page, true);
		await page.context().setOffline(true);
	}
	const key = (k) => page.keyboard.press(k),
		text = (id) => page.locator(id).innerText();
	async function lookupTerm(term, shortcut = false) {
		if (!dictionaries) return;
		const link = page.locator("#case-term");
		assert.ok((await link.getAttribute("href")).endsWith("#glossary-" + term));
		const field = page.locator("#cmd");
		await field.fill("FB");
		const pendingPage = page.context().waitForEvent("page");
		if (shortcut) await field.press("F1");
		else await link.press("Enter");
		const article = await pendingPage;
		try {
			await article.waitForURL((u) => u.hash === "#glossary-" + term);
			const heading = await article.locator("#detail h2").innerText();
			assert.ok((await link.innerText()).startsWith(heading + "（"));
			const translation = await article
				.locator("#detail .translation")
				.innerText();
			assert.ok((await link.innerText()).includes("（" + translation + "）"));
			for (const selector of [".definition", ".example-en", ".example-ja"])
				assert.ok(
					(await article.locator("#detail " + selector).innerText()).length > 0,
				);
			assert.equal(await article.evaluate(() => window.opener === null), true);
		} finally {
			await article.close();
		}
		assert.equal(await field.inputValue(), "FB");
		if (shortcut)
			assert.equal(await page.locator(":focus").getAttribute("id"), "cmd");
		await field.fill("");
	}
	async function enter(s) {
		await page.keyboard.type(String(s));
		await key("Enter");
	}
	const rows = () =>
		page
			.locator("#output tbody tr")
			.evaluateAll((rs) =>
				rs.map((r) => Array.from(r.cells, (c) => c.textContent)),
			);
	const num = (s) => Number(s.replace(/[^0-9-]/g, ""));
	async function submit(prefix, proof, deliberate = false) {
		await enter("REPLY");
		async function pick(prefix) {
			for (let n = 0; n < 3; n++) {
				if ((await page.locator(":focus").innerText()).startsWith(prefix)) {
					await key("Enter");
					return;
				}
				await key("ArrowDown");
			}
			throw Error("Choice not found: " + prefix);
		}
		if (deliberate) {
			await pick("二枚の");
			assert.match(await text(".notice"), /半額/);
		}
		await pick(prefix);
		if (deliberate) {
			await enter("9999999999");
			assert.match(await text(".notice"), /一致しません/);
		}
		await enter(proof);
		assert.match(await text("#output h2"), /引継済/);
		await key("Enter");
	}
	await key("?");
	assert.ok(await page.locator("#manual").isVisible());
	await key("Escape");
	await key("Enter");
	assert.equal(await page.locator(":focus").getAttribute("id"), "cmd");
	await lookupTerm("payment-advice", true);
	await enter("REPLY");
	assert.match(await text(".notice"), /未確認/);
	await enter("bogus");
	assert.match(await text(".notice"), /未登録/);
	const customer = (await text("#context")).match(/\d{6}/)[0];
	await enter("/nfbl5n");
	await enter("0000");
	assert.match(await text("#output"), /該当する明細/);
	await enter(customer);
	const ar = await rows();
	await enter("MAIL");
	const [[receipt, advice]] = await rows();
	assert.equal(receipt, ar[2][0]);
	const invoice = advice.match(/\d{10}/)?.[0];
	if (invoice) assert.ok(ar.slice(0, 2).some((r) => r[0] === invoice));
	await submit(invoice ? "送金通知" : "入金を", invoice || receipt, retry);
	const vendor = (await text("#context")).match(/\d{6}/)[0];
	await lookupTerm("payment-proposal");
	await enter("FBL1N " + vendor);
	const [[invoiceId, amount, , block]] = await rows();
	await enter("FB03 " + invoiceId);
	const proposal = (await text("#context")).match(/N\d{4}/)[0];
	await enter("F110 " + proposal);
	assert.match(await text("#output"), /支払実行前/);
	await submit(block === "A" ? "検収" : "今回", num(amount));
	const [po, account] = (await text("#context")).match(/\d{6,10}/g);
	await lookupTerm("gr-ir-clearing-account", true);
	await enter("ME23N " + po);
	const [, gr, ir] = await rows(),
		net = (Number(gr[1]) - Number(ir[1])) * num(gr[2]);
	await enter("FBL3N " + account);
	const mm = await rows();
	assert.equal(num(mm[0][2]) - num(mm[1][1]), net);
	await submit(net > 0 ? "入庫が" : "請求が", Math.abs(net));
	const gl = (await text("#context")).match(/\d{6}/)[0];
	await lookupTerm("reversal");
	await enter("FBL3N " + gl);
	const [first, last] = await rows();
	const expense = num(first[2]) + num(last[2]) - num(last[3]);
	await enter("FB03 " + last[0]);
	await submit(expense ? "二重計上" : "元伝票", expense);
	assert.match(
		await text("#summary"),
		new RegExp((retry ? 370 : 400) + " / 400"),
	);
	assert.ok(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	);
	await key("Enter");
	assert.match(await text("#position"), /案件 1/);
	if (retry) await page.context().setOffline(false);
	return [
		invoice === ar[0][0] ? "A" : invoice ? "B" : "none",
		block,
		Math.sign(net),
		expense === 0,
	];
}
async function main() {
	const server = process.env.ERP_LAB_SITE ? null : await serve();
	const url =
		(process.env.ERP_LAB_SITE ||
			"http://127.0.0.1:" + server.address().port + "/erp-lab/") +
		"night-desk/index.html";
	let browser;
	try {
		browser = await launchBrowser();
		const page = await browser.newPage({
				viewport: { width: 390, height: 845 },
			}),
			errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		const violations = await observePolicy(page.context());
		const resources = [];
		page.on("request", (r) => {
			if (!r.isNavigationRequest()) resources.push(r.url());
		});
		const outcomes = [new Set(), new Set(), new Set(), new Set()];
		for (const seed of [42, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
			const row = await play(page, url, seed, seed === 42, seed === 1);
			row.forEach((v, i) => outcomes[i].add(v));
			if (outcomes.every((s, i) => s.size === (i ? 2 : 3))) break;
		}
		assert.deepEqual(
			outcomes.map((s) => s.size),
			[3, 2, 2, 2],
		);
		assert.deepEqual(errors, []);
		assert.deepEqual(violations, []);
		assert.deepEqual(resources, []);
		console.log(
			"Keyboard-only shifts completed, including a disconnected shift, four bilingual dictionary lookups, all evidence variants, incorrect entries, help, scoring and replay.",
		);
	} finally {
		await browser?.close();
		server?.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
