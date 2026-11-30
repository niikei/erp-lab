// Verify the downloadable dictionary from disk with networking disabled.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { launchBrowser } = require("./public.cjs");
async function main() {
	const root = path.resolve(__dirname, "../..");
	const corpus = JSON.parse(
		fs.readFileSync(path.join(root, "book/terms.json"), "utf8"),
	);
	const url = pathToFileURL(path.join(root, "output/reference.html")).href;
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
			requests.push(route.request().url());
			return route.abort("internetdisconnected");
		});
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
		assert.deepEqual(requests, []);
		console.log(
			browser.browserType().name() +
				": " +
				total +
				" offline articles verified on a 390px screen, including English and Japanese examples, dialogue turns, messages, source links and PDF destinations.",
		);
	} finally {
		await browser.close();
	}
}
main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
