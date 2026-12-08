// Verify the distributed HTML unchanged, including audio and IME event ordering.
const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve();
	const browser = await launchBrowser();
	try {
		const url =
			process.env.ACADEMY_URL ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		const context = await browser.newContext({
			viewport: { width: 320, height: 740 },
			reducedMotion: "reduce",
		});
		await context.addInitScript(() => {
			window.notes = [];
			const Context = window.AudioContext || window.webkitAudioContext;
			const gain = Context.prototype.createGain;
			Context.prototype.createGain = function (...args) {
				window.deskContext = this;
				return gain.apply(this, args);
			};
			const start = OscillatorNode.prototype.start;
			OscillatorNode.prototype.start = function (...args) {
				window.notes.push(Math.round(this.frequency.value));
				return start.apply(this, args);
			};
		});
		const normal = await context.newPage(),
			lesson = await context.newPage();
		await Promise.all([normal.goto(url), lesson.goto(url + "?station=fb01")]);
		const field = normal.locator("#company-code"),
			cmd = lesson.locator("#cmd"),
			seal = normal.locator("#company-receipt");
		await Promise.all([field.waitFor(), cmd.waitFor()]);
		const tones = (p) => p.evaluate(() => window.notes.splice(0));
		async function send(raw, expected) {
			await field.fill(raw);
			await tones(normal);
			await normal.locator("#company-command button[type=submit]").click();
			await normal
				.locator("#company-message")
				.filter({ hasText: expected })
				.waitFor();
		}
		await normal.bringToFront();
		await field.click();
		await normal.waitForFunction(() => window.deskContext?.state === "running");
		await field.press("x");
		await normal.waitForFunction(() => window.notes.length > 0);
		const post = "POST 2026-07-31 CLACK expense 18";
		await send(post, /登録しました.*CLACK/);
		assert.equal(await seal.innerText(), "転記済");
		assert.ok((await tones(normal)).length >= 2);
		assert.equal(await seal.evaluate((el) => el.getAnimations().length), 0);
		await send(post, /登録済み.*CLACK/);
		assert.equal(await seal.isVisible(), false);
		assert.deepEqual(await tones(normal), []);
		await send(post.replace("18", "17"), /different|conflict/i);
		assert.equal(await seal.isVisible(), false);
		assert.deepEqual(await tones(normal), []);
		await send("POST 2026-07-31 BANK1 bank-line FEE OUT 18", /登録しました/);
		assert.equal(await seal.innerText(), "記録済");
		await send("POST 2026-07-31 MATCH1 reconcile BANK1 CLACK", /登録しました/);
		assert.equal(await seal.innerText(), "照合済");
		assert.ok((await tones(normal)).length >= 3);
		await send("POST 2026-07-31 RESET1 unmatch MATCH1", /登録しました/);
		assert.equal(await seal.innerText(), "取消済");
		await send(
			"POST 2026-07-31 MG1 adjust MG CLACK ADJ1 2026-07-31 5100 D 4 2400 C 4",
			/登録しました/,
		);
		assert.equal(await seal.innerText(), "転記済");
		const output = normal.locator("#company-output");
		await output
			.getByRole("cell", { name: "MG", exact: true })
			.first()
			.waitFor();
		await send(
			"POST 2026-07-31 INV ap-invoice METAL IN-7 2026-07-31 2026-07-31 200",
			/登録しました/,
		);
		await send(
			"POST 2026-07-31 PLAN pay-propose METAL 2026-08-02",
			/登録しました/,
		);
		assert.equal(await seal.innerText(), "記録済");
		await send("POST 2026-07-31 RUN pay-run PLAN", /登録しました/);
		assert.equal(await seal.innerText(), "転記済");
		await output
			.getByRole("cell", { name: "RUN.1", exact: true })
			.first()
			.waitFor();
		await send(
			"POST 2026-07-31 JV verify-submit MIKA REN 2026-07-31 FEES 2026-07-31 5100 D 8 1000 C 8",
			/登録しました/,
		);
		assert.equal(await seal.innerText(), "記録済");
		await send(
			"POST 2026-07-31 JV2 verify-submit MIKA REN 2026-07-31 FEES 2026-07-31 5100 D 8 1000 C 8",
			/登録しました/,
		);
		await send(
			"POST 2026-07-31 APPROVED verify-approve JV REN",
			/登録しました/,
		);
		assert.equal(await seal.innerText(), "転記済");
		await output
			.getByRole("cell", { name: "APPROVED.GL", exact: true })
			.first()
			.waitFor();
		await send(
			"POST 2026-07-31 DENIED verify-approve JV2 REN",
			/転記失敗.*DUPLICATE-REFERENCE/,
		);
		assert.equal(await seal.isVisible(), false);
		assert.deepEqual(await tones(normal), []);
		assert.match(await output.innerText(), /元帳明細　0件/);
		await normal.locator("#sound-volume").press("ArrowLeft");
		await lesson.waitForFunction(
			() => document.getElementById("sound-volume").value === "30",
		);
		await normal.locator("#sound-toggle").click();
		await lesson.locator('#sound-toggle[aria-pressed="false"]').waitFor();
		await lesson.bringToFront();
		await cmd.focus();
		await tones(lesson);
		const before = await lesson.locator("#position").innerText();
		// Blink supports composition through its input protocol. In the other
		// engines, use native key presses between DOM composition boundaries.
		if (browser.browserType().name() === "chromium") {
			const ime = await context.newCDPSession(lesson);
			await ime.send("Input.imeSetComposition", {
				text: "FB01",
				selectionStart: 4,
				selectionEnd: 4,
			});
			await cmd.press("Enter");
			assert.equal(await lesson.locator("#receipt-seal").isVisible(), false);
			assert.equal(await lesson.locator("#position").innerText(), before);
			await ime.send("Input.insertText", { text: "FB01" });
			await ime.detach();
		} else {
			await cmd.fill("FB01");
			await cmd.dispatchEvent("compositionstart");
			await cmd.press("Enter");
			assert.equal(await lesson.locator("#receipt-seal").isVisible(), false);
			assert.equal(await lesson.locator("#position").innerText(), before);
			await cmd.dispatchEvent("compositionend");
		}
		assert.equal(await cmd.inputValue(), "FB01");
		await cmd.press("Enter");
		await lesson.locator("#receipt-seal").waitFor();
		assert.deepEqual(await tones(lesson), []);
		await lesson.locator("#sound-toggle").click();
		await normal.locator('#sound-toggle[aria-pressed="true"]').waitFor();
		await normal.bringToFront();
		await field.fill("FB03");
		await field.press("Enter");
		await normal
			.locator("#company-output")
			.getByText("CLACK", { exact: true })
			.waitFor();
		assert.equal(await seal.isVisible(), false);
		await field.fill("FB03");
		await normal.locator("#term-search").click();
		const query = normal.locator("#term-query");
		await query.fill("伝票");
		await query.dispatchEvent("compositionstart");
		await tones(normal);
		await query.press("ArrowDown");
		await query.press("Enter");
		assert.deepEqual(await tones(normal), []);
		assert.ok(await query.evaluate((el) => el === document.activeElement));
		await query.press("Escape");
		assert.ok(await normal.locator("#term-dialog").evaluate((el) => el.open));
		await query.dispatchEvent("compositionend");
		await query.press("Enter");
		await normal.waitForFunction(
			() => document.activeElement.id === "term-results",
		);
		await normal.keyboard.press("Escape");
		assert.equal(await field.inputValue(), "FB03");
		// Some IMEs end composition before a final keydown marked 229. A
		// submit from that same key stays blocked even after compositionend.
		await field.fill("POST 2026-08-01 PREEDIT expense 5");
		const prior = await normal.locator("#company-message").innerText();
		await field.evaluate((el) => {
			el.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					keyCode: 229,
					bubbles: true,
				}),
			);
			el.form.requestSubmit();
			el.dispatchEvent(
				new KeyboardEvent("keyup", { key: "Enter", bubbles: true }),
			);
		});
		assert.equal(await normal.locator("#company-message").innerText(), prior);
		await field.press("Enter");
		await normal
			.locator("#company-message")
			.filter({ hasText: /登録しました.*PREEDIT/ })
			.waitFor();
		assert.ok((await tones(normal)).length >= 2);
		await normal.reload();
		await field.waitFor();
		assert.equal(await normal.locator("#sound-volume").inputValue(), "30");
		assert.equal(
			await normal.locator("#sound-toggle").getAttribute("aria-pressed"),
			"true",
		);
		await normal.locator("#sound-toggle").press("Enter");
		await send("POST 2026-08-01 QUIET expense 2", /登録しました/);
		assert.deepEqual(await tones(normal), []);
		assert.equal(await seal.innerText(), "転記済");
		assert.ok(
			await normal.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		console.log(
			"Verified IME confirmation followed by one deliberate submission, cross-tab mute and volume, silent replay and distinct ordinary-work receipts at 320px.",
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
