// Observe the real Web Audio output graph and native keyboard events.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = await serve(),
		browser = await launchBrowser();
	try {
		const page = await browser.newPage({
			viewport: { width: 360, height: 780 },
			reducedMotion: "reduce",
		});
		await page.addInitScript(() => {
			const Context = window.AudioContext || window.webkitAudioContext;
			const base = Context.prototype.createGain;
			window.measured = { peak: 0, voices: 0 };
			Context.prototype.createGain = function () {
				const gain = base.call(this);
				if (!window.measured.master) {
					window.measured.master = true;
					const analyser = this.createAnalyser();
					analyser.fftSize = 2048;
					gain.connect(analyser);
					const data = new Float32Array(analyser.fftSize);
					setInterval(() => {
						analyser.getFloatTimeDomainData(data);
						for (const x of data)
							window.measured.peak = Math.max(
								window.measured.peak,
								Math.abs(x),
							);
					}, 12);
				} else window.measured.voices++;
				return gain;
			};
		});
		await page.route("**/play/academy.html*", async (route) => {
			const fetched = await route.fetch();
			const html = (await fetched.text()).replace(
				"const book = JSON.parse",
				"await new Promise(resolve=>window.finishBoot=resolve); const book = JSON.parse",
			);
			const script = html.match(
				/<script type="module">([\s\S]*?)<\/script>/,
			)[1];
			const hash = createHash("sha256").update(script).digest("base64");
			await route.fulfill({
				response: fetched,
				body: html.replace(/'sha256-[^']+'/, "'sha256-" + hash + "'"),
			});
		});
		await page.goto(
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html?mode=course",
			{ waitUntil: "commit" },
		);
		await page.waitForFunction(() => typeof window.finishBoot === "function");
		assert.equal(await page.locator("#dispatch").isVisible(), false);
		const toggle = page.locator("#sound-toggle:enabled");
		await toggle.press("Enter");
		assert.equal(await toggle.getAttribute("aria-pressed"), "false");
		await toggle.press("Enter");
		assert.equal(await toggle.getAttribute("aria-pressed"), "true");
		await page.unroute("**/play/academy.html*");
		await page.evaluate(() => window.finishBoot());
		await page.locator("#resume").waitFor();
		await page.waitForFunction(
			() => document.activeElement.id === "sound-toggle",
		);
		await page.locator("#resume").focus();
		await page.keyboard.press("Enter");
		await page.locator("#cmd").waitFor();
		await page.keyboard.type("FB01", { delay: 75 });
		await page.waitForFunction(() => window.measured.peak > 0.0001);
		const keys = await page.evaluate(() => window.measured.voices);
		await page.keyboard.press("Enter");
		await page.locator("#receipt-seal").waitFor();
		assert.equal(await page.locator("#receipt-seal").innerText(), "確認済");
		assert.ok((await page.evaluate(() => window.measured.voices)) > keys);
		assert.equal(
			await page
				.locator("#receipt-seal")
				.evaluate((e) => e.getAnimations().length),
			0,
		);
		await page.locator("#sound-volume").focus();
		await page.keyboard.press("ArrowLeft");
		assert.equal(await page.locator("#sound-volume").inputValue(), "30");
		await page.locator("#sound-toggle").focus();
		await page.keyboard.press("Enter");
		assert.equal(
			await page.locator("#sound-toggle").getAttribute("aria-pressed"),
			"false",
		);
		await page.reload();
		await page.locator("[data-track=fb01]").waitFor();
		assert.equal(await page.locator("#sound-volume").inputValue(), "30");
		assert.equal(
			await page.locator("#sound-toggle").getAttribute("aria-pressed"),
			"false",
		);
		await page.locator("#resume").focus();
		await page.keyboard.press("Enter");
		await page.keyboard.type("L001 SA 2026-07-31 2026-07-31 JPY BK-731");
		await page.keyboard.press("Enter");
		await page.locator("#receipt-seal").waitFor();
		assert.equal(await page.evaluate(() => window.measured.voices), 0);
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		console.log(
			"Audible keyboard waveform, Enter feedback, persistent mute and volume, and reduced-motion receipt verified at 360px.",
		);
	} finally {
		await browser.close();
		server.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
