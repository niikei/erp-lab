const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { launchBrowser, serve } = require("./public.cjs");

const key = "erp-lab-academy-2";
const snapshot = (p) =>
	p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const ready = (p) => p.locator('#station[aria-busy="false"]').waitFor();
async function open(page, url) {
	await page.goto(url);
	const gate = page.getByRole("button", { name: "Open the page" });
	if (await gate.isVisible()) await gate.click();
	await page.locator("#cmd").waitFor();
	await ready(page);
}
async function enter(page, value) {
	await page.locator("#cmd").fill(value);
	await page.locator("#cmd").press("Enter");
	await ready(page);
}
async function run(browser, url, fallback) {
	const context = await browser.newContext();
	try {
		if (fallback)
			await context.addInitScript(() =>
				Object.defineProperty(navigator, "locks", {
					value: {
						request: () => Promise.reject(Error("Web Locks unavailable")),
					},
				}),
			);
		const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
		const legacy = "erp-lab-academy-1";
		await a.route("**/migration-fixture", (route) =>
			route.fulfill({
				contentType: "text/html",
				body: "<title>migration</title>",
			}),
		);
		await a.goto(new URL("migration-fixture", url).href);
		await a.evaluate(
			(k) =>
				localStorage.setItem(
					k,
					JSON.stringify({
						seed: 4444,
						records: { "study-foundations": { i: 1, events: [] } },
					}),
				),
			legacy,
		);
		await Promise.all([
			open(a, url + "?station=fb01"),
			open(b, url + "?station=pool"),
		]);
		await Promise.all([enter(a, "FB01"), enter(b, "F3266A")]);
		let state = await snapshot(a);
		assert.equal(state.seed, 4444);
		assert.equal(state.records["study-foundations"].i, 1);
		assert.equal(state.records.pool.i, 1);
		assert.equal(state.records.fb01.i, 1);
		await b.evaluate(
			(k) => localStorage.setItem(k, JSON.stringify({ seed: 1, records: {} })),
			legacy,
		);
		await a.locator("#buttons button").first().click();
		await enter(a, "L001 SA 2026-07-31 2026-07-31 JPY BK-731");
		await a.locator("#buttons button").first().click();
		await open(b, url + "?station=fb01");
		await enter(a, "40 5100 75");
		await enter(b, "50 1000 75");
		assert.match(await b.locator("#feedback").innerText(), /別のタブ/);
		assert.equal(await b.locator("#cmd").inputValue(), "50 1000 75");
		assert.equal((await snapshot(b)).records.fb01.draft.lines.length, 1);
		await enter(b, "50 1000 75");
		await b.locator("#home").click();
		await b.locator(".handbook summary").click();
		const download = b.waitForEvent("download");
		await b.locator("#handbook-save").click();
		const path = await (await download).path();
		const exported = JSON.parse(
			JSON.parse(await fs.readFile(path, "utf8")).data,
		);
		assert.equal(exported.records.fb01.draft.lines.length, 2);
		assert.equal(exported.records.pool.i, 1);
		await b.locator("#handbook-file").setInputFiles(path);
		const restored = a.waitForEvent("load");
		await b.locator("#handbook-apply").click();
		await a.waitForFunction(
			([k, g]) => JSON.parse(localStorage.getItem(k)).generation !== g,
			[key, state.generation],
		);
		await restored;
		await open(a, url + "?station=fb01");
		await enter(a, "DRAFT");
		assert.match(await a.locator("#screen").innerText(), /75/);
		state = await snapshot(a);
		assert.equal(state.seed, 4444);
		assert.deepEqual(
			state.records.fb01.draft.lines,
			exported.records.fb01.draft.lines,
		);
		assert.equal(state.records.pool.i, 1);
	} finally {
		await context.close();
	}
}
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	const browser = await launchBrowser();
	try {
		for (const fallback of [false, true]) await run(browser, url, fallback);
		console.log(
			"Concurrent shifts, stale draft review, previous-edition migration and portable restore passed with Web Locks and IndexedDB.",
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
