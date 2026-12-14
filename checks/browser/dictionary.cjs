// Verify the downloadable dictionary from disk with networking disabled.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { launchBrowser } = require("./public.cjs");
async function main() {
	const root = path.resolve(__dirname, "../..");
	const corpus = JSON.parse(
		fs.readFileSync(path.join(root, "book/terms.json"), "utf8"),
	);
	const url = process.env.ERP_LAB_SITE
		? new URL("reference.html", process.env.ERP_LAB_SITE).href
		: pathToFileURL(path.join(root, "output/reference.html")).href;
	const gameUrl = process.env.ERP_LAB_SITE
		? new URL("play/academy.html", url).href
		: pathToFileURL(path.join(root, "play/academy.html")).href;
	const groups = [
		["terms", "term", "glossary"],
		["dialogues", "dialogue", "dialogue"],
		["cases", "case", "case"],
		["apps", "app", "app"],
	];
	const browser = await launchBrowser();
	let total = 0;
	try {
		const context = await browser.newContext({
			viewport: { width: 390, height: 844 },
		});
		const requests = [];
		await context.route(/^https?:/, (route) => {
			if (
				process.env.ERP_LAB_SITE &&
				route.request().isNavigationRequest() &&
				[url, gameUrl].includes(new URL(route.request().url()).href)
			)
				return route.continue();
			requests.push(route.request().url());
			return route.abort("internetdisconnected");
		});
		const explorer = await context.newPage();
		await explorer.goto(url);
		const policy = await explorer.evaluate(() => ({
			meta: document.querySelector('meta[http-equiv="Content-Security-Policy"]')
				.content,
			js: document.querySelector("script:not([type])").textContent,
			css: document.querySelector("style").textContent,
		}));
		const directives = Object.fromEntries(
			policy.meta.split(";").map((s) => {
				const [key, ...values] = s.trim().split(/\s+/);
				return [key, values];
			}),
		);
		const hash = (content) =>
			"'sha256-" + createHash("sha256").update(content).digest("base64") + "'";
		assert.deepEqual(directives["script-src"], [hash(policy.js)]);
		assert.deepEqual(directives["style-src"], [hash(policy.css)]);
		assert.deepEqual(directives["connect-src"], ["'none'"]);
		const q = explorer.locator("#q"),
			filter = explorer.locator("#group"),
			detail = explorer.locator("#detail");
		for (const [query, key] of [
			["ＳＥ１６Ｈ", "se16h"],
			["/oSU01", "su01"],
			["/nRZ11", "rz11"],
			["BKPF.BUDAT", "budat"],
			["acdoca.racct", "racct"],
			["ACDOCA-RBUKRS", "rbukrs"],
		]) {
			await q.fill(query);
			await q.press("Enter");
			assert.equal(new URL(explorer.url()).hash, "#glossary-" + key);
		}
		await q.fill("se16h");
		const area = explorer.locator("#area");
		await area.selectOption("BASIS");
		assert.ok(
			await explorer.locator('#list [data-key="glossary-se16h"]').isVisible(),
		);
		await area.selectOption("");
		await q.fill("ＭＲ１１ＳＨＯＷ");
		await q.press("Enter");
		await detail
			.getByRole("heading", {
				name: "Display/Cancel Account Maintenance Document",
			})
			.waitFor();
		assert.ok(await detail.evaluate((e) => document.activeElement === e));
		await explorer.keyboard.press("Escape");
		assert.ok(await q.evaluate((e) => document.activeElement === e));
		await filter.selectOption("app");
		await q.fill("GR/IR");
		await q.press("ArrowDown");
		await explorer.keyboard.press("End");
		const current = await explorer.evaluate(
			() => document.activeElement.dataset.key,
		);
		await explorer.keyboard.press("Enter");
		assert.equal(new URL(explorer.url()).hash, "#" + current);
		const link = detail.locator(".related a").first();
		await link.press("Enter");
		assert.notEqual(new URL(explorer.url()).hash, "#" + current);
		await explorer.goBack();
		assert.equal(await q.inputValue(), "GR/IR");
		assert.equal(await filter.inputValue(), "app");
		assert.equal(
			await explorer
				.locator('#list [aria-current="true"]')
				.getAttribute("data-key"),
			current,
		);
		const selectedButton = explorer.locator('#list [aria-current="true"]');
		assert.equal(
			await explorer.locator('#list button[tabindex="0"]').count(),
			1,
		);
		assert.ok(
			await selectedButton.evaluate((b) => {
				const row = b.getBoundingClientRect(),
					box = b.closest("ul").getBoundingClientRect();
				return row.top >= box.top - 1 && row.bottom <= box.bottom + 1;
			}),
		);
		await explorer.goForward();
		await explorer.goBack();
		assert.equal(await q.inputValue(), "GR/IR");
		await explorer.close();
		for (const [group, filter, prefix] of groups) {
			const list = corpus[group];
			for (let i = 0; i < list.length; i += 16) {
				const page = await context.newPage();
				await page.goto(url);
				await page.locator("#group").selectOption(filter);
				for (const entry of list.slice(i, i + 16)) {
					const anchor = prefix + "-" + entry.key;
					await page
						.locator("#q")
						.fill(group === "apps" ? entry.key.toUpperCase() : entry.english);
					await page.locator('#list button[data-key="' + anchor + '"]').click();
					const content = await page.locator("#detail").innerText();
					assert.equal(
						await page.locator("#detail h2").textContent(),
						entry.english,
					);
					assert.ok(content.includes(entry.japanese || entry.symptom_ja));
					assert.equal(new URL(page.url()).hash, "#" + anchor);
					const strings =
						group === "terms"
							? [
									entry.definition,
									entry.definition_ja,
									entry.example_en,
									entry.example_ja,
								]
							: group === "dialogues"
								? [
										...entry.turns.flatMap((t) => [t.en, t.ja]),
										...entry.system_messages.flatMap((m) => [
											m.code,
											m.en,
											m.ja,
										]),
									]
								: group === "cases"
									? [...entry.evidence_ja, entry.decision_ja]
									: [entry.evidence_ja, entry.lab_ja];
					for (const field of strings)
						assert.ok(content.includes(field), entry.key + " " + field);
					const practice = await page
						.locator("#detail .practice-links a")
						.evaluateAll((links) =>
							links.map((a) => new URL(a.href).searchParams.get("station")),
						);
					assert.deepEqual(
						practice,
						corpus.practice
							.filter((s) => s.articles.includes(anchor))
							.map((s) => s.station),
					);
					const jump = await page.locator("article .jump").getAttribute("href");
					assert.match(jump, /^pdf\/erp-lab\.pdf#page=[1-9]\d*$/);
					const links = await page
						.locator("#detail a")
						.evaluateAll((items) => items.map((x) => x.getAttribute("href")));
					for (const id of entry.sources)
						assert.ok(
							links.includes(corpus.sources.find((s) => s.id === id).url),
						);
					assert.ok(
						await page.evaluate(
							() => document.documentElement.scrollWidth <= innerWidth,
						),
						entry.key,
					);
					++total;
				}
				await page.close();
			}
		}
		const game = await context.newPage();
		await game.goto(gameUrl);
		await game.locator("#company-code").waitFor();
		await game.locator("#term-search").press("Enter");
		await game.locator("#term-dialog[open]").waitFor();
		const results = game.locator("#term-results"),
			article = game.locator("#term-content");
		assert.equal(await results.locator("option").count(), total);
		const reader = await game.locator("#catalog").evaluate((el) => {
			const catalog = JSON.parse(el.textContent);
			return { pages: catalog.dictionary.pages, contents: catalog.pages };
		});
		for (const [group, type, prefix] of groups) {
			for (const entry of corpus[group]) {
				const anchor = prefix + "-" + entry.key;
				await results.selectOption(type === "term" ? entry.key : anchor);
				assert.equal(await article.getAttribute("data-article"), anchor);
				assert.equal(await article.locator("h3").innerText(), entry.english);
				const summary = article.locator(".term-reading summary");
				const page = reader.pages[anchor];
				assert.equal(await summary.innerText(), "教科書 " + page + " 頁を読む");
				await summary.press("Enter");
				const body = article.locator(".term-reading pre");
				await body.waitFor();
				const pdf = article.locator(".term-reading a");
				assert.equal(
					await pdf.getAttribute("href"),
					"https://niikei.github.io/erp-lab/pdf/erp-lab.pdf#page=" + page,
				);
				const text = await body.textContent();
				assert.ok(text.length > 0, anchor);
				assert.equal(text, reader.contents[page - 1], anchor);
				const links = await article
					.locator("a")
					.evaluateAll((links) => links.map((a) => a.href));
				for (const id of entry.sources)
					assert.ok(
						links.includes(corpus.sources.find((s) => s.id === id).url),
						id,
					);
				assert.ok(
					links.includes("https://niikei.github.io/erp-lab/#" + anchor),
				);
			}
		}
		await game.close();
		assert.deepEqual(requests, []);
		console.log(
			browser.browserType().name() +
				": " +
				total +
				" articles verified in both reading editions at 390px, including examples, conversations, official sources, exercise links and embedded textbook pages.",
		);
	} finally {
		await browser.close();
	}
}
main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
