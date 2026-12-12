const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { launchBrowser, serve } = require("./public.cjs");

async function checkDiagrams(page, stacked) {
	const pairs = page.locator(".diagram-pair");
	assert.equal(await pairs.count(), 2);
	for (const pair of await pairs.all()) {
		const panels = pair.locator(":scope > svg");
		assert.equal(await panels.count(), 2);
		const first = await panels.first().boundingBox();
		const second = await panels.last().boundingBox();
		assert.ok(
			stacked
				? second.y >= first.y + first.height - 1
				: second.x >= first.x + first.width - 1,
		);
	}
	// Typst exports each document box and its label glyphs in the same SVG group.
	const boxes = pairs.locator('path[fill="#ffffff"]');
	assert.equal(await boxes.count(), 13);
	assert.ok(
		await boxes.evaluateAll((nodes) =>
			nodes.every((node) => {
				const box = node.getBoundingClientRect();
				const glyphs = Array.from(node.parentElement.querySelectorAll("use"));
				return (
					glyphs.length > 0 &&
					glyphs.every((glyph) => {
						const r = glyph.getBoundingClientRect();
						return (
							r.left >= box.left - 1 &&
							r.right <= box.right + 1 &&
							r.top >= box.top - 1 &&
							r.bottom <= box.bottom + 1
						);
					})
				);
			}),
		),
		"a document label escaped its box",
	);
}

async function main() {
	const server = process.env.ERP_LAB_SITE ? null : await serve();
	const site =
		process.env.ERP_LAB_SITE ||
		`http://127.0.0.1:${server.address().port}/erp-lab/`;
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage({
			viewport: { width: 390, height: 844 },
		});
		await page.goto(site);
		await page.getByRole("heading", { level: 1 }).waitFor();
		assert.ok(
			await page
				.locator(".hero img")
				.evaluate((img) => img.complete && img.naturalWidth > 0),
		);
		const links = await page
			.locator("main a")
			.evaluateAll((items) => items.map((a) => a.href));
		for (const href of new Set(
			links
				.filter((url) => url.startsWith(site))
				.map((url) => url.split(/[?#]/)[0]),
		)) {
			assert.ok((await page.request.head(href)).ok(), href);
		}
		await page.getByRole("link", { name: "教科書を読む" }).click();
		assert.equal(new URL(page.url()).pathname, new URL("book/", site).pathname);
		const summary = page.getByText("章・節の目次", { exact: true });
		await summary.click();
		await page.getByRole("link", { name: /^1 勘定の左右/ }).click();
		assert.equal(new URL(page.url()).hash, "#foundations");
		const corpus = JSON.parse(
			fs.readFileSync(path.join(__dirname, "../../book/terms.json"), "utf8"),
		);
		const anchors = [
			["terms", "glossary"],
			["cases", "case"],
			["apps", "app"],
			["dialogues", "dialogue"],
		].flatMap(([group, prefix]) =>
			corpus[group].map((item) => prefix + "-" + item.key),
		);
		assert.deepEqual(
			await page.evaluate(
				(anchors) => anchors.filter((key) => !document.getElementById(key)),
				anchors,
			),
			[],
		);
		assert.deepEqual(
			await page.evaluate(() =>
				Array.from(document.querySelectorAll('main a[href^="#"]'), (a) =>
					a.hash.slice(1),
				).filter((id) => !document.getElementById(decodeURIComponent(id))),
			),
			[],
		);
		assert.ok((await page.locator("math").count()) > 0);
		assert.ok((await page.locator("main svg").count()) > 0);
		assert.ok((await page.locator("main img[alt]").count()) >= 2);
		for (const width of [320, 390, 1280]) {
			await page.setViewportSize({ width, height: 820 });
			for (const path of ["book/#architecture", ""]) {
				await page.goto(new URL(path, site).href);
				if (path.startsWith("book/")) await checkDiagrams(page, width < 500);
				assert.ok(
					await page.evaluate(
						() => document.documentElement.scrollWidth <= innerWidth,
					),
					path + " overflow at " + width,
				);
			}
		}
		await page.goto(new URL("#glossary-asset", site).href);
		await page.getByRole("heading", { name: "asset", exact: true }).waitFor();
		assert.equal(
			new URL(page.url()).pathname,
			new URL("reference.html", site).pathname,
		);
		console.log(
			"Homepage destinations, dictionary bookmarks and HTML textbook verified at mobile and desktop widths.",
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
