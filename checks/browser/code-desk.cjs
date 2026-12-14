const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
const { observeKeyboardAudio, tones } = require("./keyboard.cjs");
const { observePolicy, checkDocumentPolicy } = require("./document-policy.cjs");

async function hearWord(page, container, word, mobile) {
	const button = container.getByRole("button", {
		name: word + " のドイツ語の発音を聞く",
		exact: true,
	});
	if (mobile) await button.tap();
	else await button.press("Enter");
	await page.waitForFunction(
		(word) => {
			const audio = document.getElementById("german-player");
			const source = Array.from(
				document.getElementById("german-clips").content.querySelectorAll("a"),
			).find((link) => link.textContent === word);
			return (
				audio.currentSrc === source.getAttribute("href") &&
				audio.duration > 0 &&
				audio.currentTime > 0
			);
		},
		word,
		{ timeout: 5000 },
	);
}

async function swipe(page, target, dx, dy, whileHeld, xFraction = 0.5) {
	const box = await target.boundingBox();
	const x = box.x + box.width * xFraction,
		y = box.y + box.height / 2;
	if (page.context().browser().browserType().name() === "chromium") {
		const cdp = await page.context().newCDPSession(page);
		try {
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [{ x, y }],
			});
			for (const scale of [0.4, 1])
				await cdp.send("Input.dispatchTouchEvent", {
					type: "touchMove",
					touchPoints: [{ x: x + dx * scale, y: y + dy * scale }],
				});
			if (whileHeld) await whileHeld();
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchEnd",
				touchPoints: [],
			});
		} finally {
			await cdp.detach();
		}
	} else {
		for (const [type, scale] of [
			["touchstart", 0],
			["touchmove", 0.4],
			["touchmove", 1],
			["touchend", 1],
		]) {
			if (type === "touchend" && whileHeld) await whileHeld();
			await target.evaluate(
				(node, { type, x, y }) => {
					const t = { identifier: 33, clientX: x, clientY: y };
					node.dispatchEvent(
						Object.assign(
							new Event(type, { bubbles: true, cancelable: true }),
							{
								touches: type === "touchend" ? [] : [t],
								changedTouches: [t],
							},
						),
					);
				},
				{ type, x: x + dx * scale, y: y + dy * scale },
			);
		}
	}
}

async function main() {
	const server = process.env.ERP_LAB_SITE ? null : await serve();
	const site =
		process.env.ERP_LAB_SITE ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/";
	const browser = await launchBrowser();
	try {
		for (const mobile of [false, true]) {
			const context = await browser.newContext({
				viewport: { width: mobile ? 360 : 1050, height: mobile ? 568 : 800 },
				hasTouch: mobile,
				isMobile: mobile,
				reducedMotion: "reduce",
			});
			await observeKeyboardAudio(context);
			const violations = await observePolicy(context),
				page = await context.newPage(),
				errors = [];
			page.on("pageerror", (e) => errors.push(e.message));
			await page.goto(new URL("code-desk/", site).href);
			await checkDocumentPolicy(page, true);
			const start = page.locator("#start"),
				answer = page.locator("#answer"),
				choices = page.locator("#choices");
			const quality = await page.evaluate(() => ({
				count: dispatchCards.length,
				unique: new Set(dispatchCards.map((c) => c.id)).size,
				missingCodeFeedback: dispatchCards
					.filter((c) =>
						[
							"T-code",
							"Table",
							"Field",
							"English name",
							"Fiori App ID",
						].includes(c.kind),
					)
					.filter(
						(c) =>
							(!memoryFor(c)?.cue && !rootForCard(c)?.mnemonic) ||
							c.alternatives.some((a) => !choiceMeaning(c, a)),
					)
					.map((c) => c.id),
				invalid: dispatchCards
					.filter(
						(c) =>
							!c.tags.length ||
							![1, 2, 3].includes(c.level) ||
							!c.explanation ||
							/(?:^|[。「、])(?:図の|図では|上図|下図)/.test(c.question) ||
							!c.termKeys.length ||
							c.termKeys.some((k) => !quizTerms.get(k)?.definition_ja) ||
							new Set(c.alternatives).size < 3 ||
							c.alternatives.some((a) =>
								[c.answer, ...(c.aliases || [])].includes(a),
							),
					)
					.map((c) => c.id),
			}));
			assert.ok(quality.count >= 200);
			assert.equal(quality.count, quality.unique);
			assert.deepEqual(quality.invalid, []);
			assert.deepEqual(quality.missingCodeFeedback, []);
			await page.clock.install();
			await page.clock.pauseAt(new Date(Date.now() + 1000));
			await page.locator("#start:enabled").waitFor();
			assert.ok(
				await page.getByLabel("解答解説を読んでから進める").isChecked(),
			);
			if (mobile) await start.tap();
			else await start.press("Enter");
			await page.locator("#question[data-card]").waitFor();
			assert.ok((await tones(page)).includes(495), "round starts audibly");
			assert.match(await page.locator("#question").innerText(), /BKPF-BUDAT/);
			assert.equal(await page.locator("input[value=delay]").isChecked(), true);
			const hint = page.getByRole("button", { name: "ドイツ語ヒント" });
			assert.equal(await page.locator("#root-clue").isVisible(), false);
			await hint.click();
			assert.equal(
				await page.locator("#root-clue").innerText(),
				"Buchungsdatum",
			);
			assert.equal(await choices.isVisible(), false);
			await hint.click();
			await answer.pressSequentially("post");
			assert.ok((await tones(page)).includes(430), "key return");
			await answer.press("Backspace");
			assert.ok((await tones(page)).includes(180), "erase key");
			await answer.pressSequentially("t");
			await answer.press("F2");
			assert.equal(await page.locator("input[value=never]").isChecked(), true);
			await answer.press("F2");
			assert.equal(await page.locator("input[value=manual]").isChecked(), true);
			await page.clock.runFor(2500);
			assert.equal(await choices.isVisible(), false);
			await page.locator("#reveal-choices").press("Enter");
			assert.equal(await choices.isVisible(), true);
			assert.ok((await tones(page)).includes(1175), "choices revealed");
			await answer.press("F2");
			assert.equal(await choices.isVisible(), true);
			await answer.press("F2");
			assert.equal(
				await answer.evaluate((node) => node === document.activeElement),
				true,
			);

			// A fresh question starts its own delay. Until then, elapsed time is retained.
			assert.equal(await choices.isVisible(), true);
			await page.locator("input[value=never]").check();
			assert.equal(await choices.isVisible(), false);
			await page.locator("input[value=now]").check();
			assert.equal(await answer.inputValue(), "post");
			if (mobile)
				await choices
					.getByRole("button", { name: "Posting Date", exact: true })
					.tap();
			else {
				await answer.fill("posting date in the document");
				await answer.press("Enter");
			}
			await page.locator("#feedback[data-result=hit]").waitFor();
			assert.ok((await tones(page)).includes(784), "correct answer chime");
			assert.equal(
				await page.locator("#feedback").getAttribute("data-result"),
				"hit",
			);
			const dialog = page.getByRole("dialog");
			assert.ok(await dialog.evaluate((node) => node.matches(":modal")));
			const next = dialog.locator("#next");
			await page.clock.runFor(10000);
			assert.match(await page.locator("#question").innerText(), /BKPF-BUDAT/);
			const review = page.locator("#review");
			assert.match(await review.innerText(), /Buchungsdatum/);
			assert.ok(
				await review
					.locator(":scope > .root-detail")
					.getByRole("link", { name: "SAP の資料" })
					.isVisible(),
			);
			assert.ok(
				await review
					.locator("p")
					.first()
					.evaluate((node) => {
						const box = node.getBoundingClientRect();
						return box.top >= 0 && box.bottom <= innerHeight;
					}),
			);
			await context.setOffline(true);
			await hearWord(page, review, "Buchungsdatum", mobile);
			const tablePanel = review.getByRole("region", { name: "左側のテーブル" });
			assert.match(
				await tablePanel.innerText(),
				/Accounting Document Header（会計伝票ヘッダ）/,
			);
			await hearWord(page, tablePanel, "Buchhaltungsbelegkopf", mobile);
			assert.equal(
				await review
					.getByRole("button", { name: "Posting Date のドイツ語の発音を聞く" })
					.count(),
				0,
			);
			assert.match(await page.locator("#question").innerText(), /BKPF-BUDAT/);
			const initialBox = await next.boundingBox();
			assert.ok(
				initialBox.height >= 44 &&
					initialBox.y + initialBox.height <= page.viewportSize().height,
			);
			await review.locator("summary").click();
			const scrolled = await dialog.locator(".review-body").evaluate((node) => {
				node.scrollTop = node.scrollHeight;
				return node.scrollTop;
			});
			if (mobile) {
				assert.ok(scrolled > 0);
				await swipe(page, page.locator("#lower-review"), 0, 85, undefined, 0.9);
				await page.locator("#open-review").click();
				assert.ok(
					await dialog
						.locator(".review-body")
						.evaluate(
							(node) =>
								Math.abs(
									node.scrollTop - node.scrollHeight + node.clientHeight,
								) < 2,
						),
				);
				const body = dialog.locator(".review-body");
				if (browser.browserType().name() === "chromium") {
					await swipe(page, body, 0, 90);
					assert.ok(await dialog.isVisible());
					assert.ok((await body.evaluate((node) => node.scrollTop)) < scrolled);
				}
			}
			assert.deepEqual(await next.boundingBox(), initialBox);
			await page.keyboard.press("Escape");
			assert.equal(await dialog.count(), 0);
			await page.getByRole("button", { name: "解説をもう一度開く" }).click();
			assert.equal(
				await dialog.locator(".review-body").evaluate((n) => n.scrollTop),
				0,
			);
			if (mobile) {
				for (const fraction of [0.5, 0.85]) {
					await swipe(
						page,
						page.locator("#feedback"),
						0,
						85,
						undefined,
						fraction,
					);
					await page.locator("#open-review").click();
				}
				await swipe(page, page.locator("#feedback"), -8, 25);
				assert.ok(await next.isVisible());
				const sheet = dialog.locator(".review-sheet");
				const startX = (await sheet.boundingBox()).x;
				await page.emulateMedia({ reducedMotion: "no-preference" });
				await swipe(page, page.locator("#feedback"), -25, 2, async () => {
					await page.waitForFunction(
						(want) =>
							Math.abs(
								document.querySelector(".review-sheet").getBoundingClientRect()
									.x - want,
							) < 2,
						startX - 25,
					);
					assert.equal(
						await page.locator("#swipe-label[data-ready]").count(),
						0,
					);
				});
				await page.waitForFunction(
					() => !document.querySelector(".review-sheet").style.transform,
				);
				assert.equal((await sheet.boundingBox()).x, startX);
				await page.emulateMedia({ reducedMotion: "reduce" });
				assert.ok(await next.isVisible());
				await swipe(page, page.locator("#feedback"), -100, 4, async () => {
					await page.locator("#swipe-label[data-ready]").waitFor();
					assert.ok(await page.locator(".swipe-underlay").isVisible());
					assert.equal(
						await page.locator("#swipe-position").innerText(),
						"2 / 8",
					);
					assert.equal(
						await page.evaluate(
							() =>
								!!document
									.elementFromPoint(
										innerWidth - 18,
										document
											.querySelector("#review-dialog")
											.getBoundingClientRect().y + 100,
									)
									?.closest(".review-sheet"),
						),
						false,
					);
					assert.ok(Math.abs((await sheet.boundingBox()).x - startX + 100) < 2);
					assert.equal(
						await page.locator("#swipe-label").innerText(),
						"離すと次へ",
					);
				});
			} else await page.keyboard.press("Enter");
			assert.match(
				await page.locator("#topic").innerText(),
				/購買・製造.*English name/,
			);
			await page.locator("input[value=delay]").check();
			assert.equal(await choices.isVisible(), false);
			await page.clock.runFor(1999);
			assert.equal(await choices.isVisible(), false);
			assert.ok(!(await tones(page)).includes(1175), "no premature hint sound");
			await page.clock.runFor(1);
			assert.equal(await choices.isVisible(), true);
			assert.deepEqual(await tones(page), [880, 1175]);
			await hearWord(page, page.locator("#log"), "Buchung", mobile);
			await context.setOffline(false);
			const kinds = new Set();
			let missed;
			for (let n = 1; n < 8; n++) {
				const card = await page.evaluate(() =>
					dispatchCards.find(
						(c) => c.id === document.querySelector("#question").dataset.card,
					),
				);
				kinds.add(card.kind);
				if (n === 1) missed = card;
				await answer.fill(n === 1 ? "fixture-miss" : card.answer.toLowerCase());
				await answer.press("Enter");
				await page.locator("#feedback[data-result]").waitFor();
				const notes = await tones(page);
				if (n === 1) assert.ok(notes.includes(294), "soft correction");
				if (n === 4) assert.ok(notes.includes(1047), "three consecutive hits");
				if (n === 1) {
					await page.clock.runFor(10000);
					assert.match(await review.innerText(), /fixture-miss/);
					assert.equal(
						await page.locator("#question").getAttribute("data-card"),
						card.id,
					);
				}
				if (mobile && n === 7) {
					await page.emulateMedia({ reducedMotion: "no-preference" });
					await swipe(page, page.locator("#feedback"), -100, 3, async () => {
						await page.locator("#swipe-label[data-ready]").waitFor();
						assert.equal(
							await page.locator("#swipe-label").innerText(),
							"離すと結果へ",
						);
					});
					await page.locator("#end").waitFor();
					await page.emulateMedia({ reducedMotion: "reduce" });
				} else if (mobile) await next.tap();
				else await next.press("Enter");
			}
			assert.equal(kinds.size, 7);
			assert.ok(kinds.has("English name"));
			assert.match(await page.locator("#total").innerText(), /7 ／ 8/);
			assert.equal(await page.locator("#log li").count(), 8);
			assert.equal(
				await page.locator("#log li").filter({ hasText: "要復習" }).count(),
				1,
			);
			assert.match(
				await page.locator("#lifetime").innerText(),
				/挑戦 8 回 ／ 正解 7 回/,
			);
			await page.reload();
			await page.locator("#weak:enabled").waitFor();
			await page.locator("#records summary").click();
			await page.clock.runFor(30);
			await page.locator("#attempted li").first().waitFor();
			assert.equal(await page.locator("#attempted li").count(), 8);
			assert.match(
				await page.locator("#lifetime").innerText(),
				/挑戦 8 回 ／ 正解 7 回/,
			);
			for (let i = 1; i <= 3; i++) {
				await page.locator("#weak").press("Enter");
				await page.locator("#round").waitFor();
				assert.equal(await page.locator("#progress").getAttribute("max"), "1");
				assert.equal(
					await page.locator("#question").getAttribute("data-card"),
					missed.id,
				);
				await answer.fill(missed.answer);
				await answer.press("Enter");
				await page.locator("#next").waitFor();
				assert.equal(await next.innerText(), "結果を見る　↵");
				await page.clock.runFor(2500);
				assert.equal(await page.locator("#round").isVisible(), true);
				await page.locator("#next").press("Enter");
				assert.match(await page.locator("#total").innerText(), /1 ／ 1/);
			}
			assert.equal(await page.locator("#weak").isDisabled(), true);
			await page.locator("#tag").selectOption("会計照会");
			await page.locator("#difficulty").selectOption("1");
			assert.equal(await page.locator("#again").isDisabled(), true);
			await page.locator("#difficulty").selectOption("3");
			await page.locator("#again").press("Enter");
			await page.locator("#round").waitFor();
			assert.equal(
				await page.locator("#question").getAttribute("data-card"),
				"landscape/journal-role",
			);
			await answer.fill("SAP_BR_GL_ACCOUNTANT");
			await answer.press("Enter");
			await page.locator("#next").waitFor();
			await review.locator("summary").click();
			assert.ok(
				await page
					.getByRole("link", { name: "教科書の構成図を開く" })
					.isVisible(),
			);
			assert.match(await review.locator("dl").innerText(), /Joule/);
			assert.equal(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
				true,
			);
			await next.click();
			assert.ok((await tones(page)).includes(1047), "perfect round fanfare");
			await page.getByText("操作音", { exact: true }).click();
			await page.locator("#sound-toggle").click();
			await tones(page);
			await page.getByLabel("解答解説を読んでから進める").uncheck();
			await page.locator("#again").click();
			await answer.fill("SAP_BR_GL_ACCOUNTANT");
			await answer.press("Enter");
			await page.locator("#total").waitFor();
			assert.equal(await dialog.count(), 0);
			assert.deepEqual(await tones(page), [], "muted round stays silent");
			assert.match(await page.locator("#total").innerText(), /1 ／ 1/);
			assert.match(
				await page.locator("#log").innerText(),
				/SAP_BR_GL_ACCOUNTANT/,
			);
			await page.goto(new URL("code-desk/?lexicon=EKPO", site).href);
			const search = page.locator("#root-search");
			const rows = page.locator("#root-results details");
			assert.equal(await rows.count(), 1);
			assert.equal(
				(await rows.locator("mark").allTextContents()).join("").toUpperCase(),
				"EKPO",
			);
			await hearWord(page, rows, "Einkaufsbelegposition", mobile);
			const missingClips = await page.evaluate(() => {
				const clips = new Set(
					[
						...document
							.getElementById("german-clips")
							.content.querySelectorAll("a"),
					]
						.filter((a) => a.href.startsWith("data:audio/mpeg"))
						.map((a) => a.textContent),
				);
				return [...rootEntries, ...sapWords]
					.filter((r) =>
						[r.german, ...(r.also || [])].some((name) => !clips.has(name)),
					)
					.map((r) => r.code || r.german);
			});
			assert.deepEqual(missingClips, []);
			for (const [query, code] of [
				["Kopf", "BKPF"],
				["buchungsschluessel", "BSCHL"],
				["転記日", "BUDAT"],
				["posting date", "BUDAT"],
				["EKPO-EBELP", "EBELP"],
				["SHKZG=S", "SHKZG=S"],
			]) {
				await search.fill(query);
				assert.ok(
					(await rows.locator("summary code").allTextContents()).includes(code),
				);
			}
			await search.fill("acdoca.racct");
			assert.equal(await rows.count(), 1);
			assert.match(await rows.innerText(), /Receiver.*ACCT.*Account.*SACCT/);
			await hearWord(page, rows, "Kontonummer", mobile);
			assert.deepEqual(
				await page.evaluate(() =>
					["BUKRS", "RBUKRS"].map(
						(code) =>
							dispatchCards
								.find((c) => c.id === "de-code/" + code)
								.question.split(" ")[0],
					),
				),
				["BKPF", "ACDOCA"],
			);
			await search.fill("zzzz");
			assert.equal(await rows.count(), 0);
			for (const direction of ["de-code", "code-de"]) {
				await page.goto(new URL("code-desk/?practice=" + direction, site).href);
				await page.locator("#start:enabled").click();
				await page.locator("#question[data-card]").waitFor();
				const card = await page.evaluate(() =>
					dispatchCards.find(
						(c) => c.id === document.getElementById("question").dataset.card,
					),
				);
				assert.equal(card.direction, direction);
				await page.getByRole("button", { name: "意味のヒント" }).click();
				assert.ok(
					!(await page.locator("#root-clue").innerText()).includes(card.answer),
				);
				await answer.fill(
					direction === "code-de" ? card.aliases[0] : card.answer,
				);
				await answer.press("Enter");
				await page.locator("#feedback[data-result=hit]").waitFor();
				assert.ok(
					await review
						.getByRole("link", { name: "語源辞典で開く" })
						.isVisible(),
				);
				assert.equal(
					await review.locator(".root-detail code").textContent(),
					card.rootCode,
				);
			}
			// Replay the item-number question through the normal weak-question flow.
			await page.evaluate(async () => {
				const history = quizHistory();
				await history.open();
				await history.record("de-code/EBELP", false);
			});
			await page.goto(new URL("code-desk/?practice=de-code", site).href);
			await page.locator("#weak:enabled").click();
			await page.locator('#question[data-card="de-code/EBELP"]').waitFor();
			await answer.fill("?");
			await answer.press("Enter");
			await page.locator("#feedback[data-result=miss]").waitFor();
			assert.match(
				await review.locator(".root-mnemonic").innerText(),
				/E（Einkauf.*BEL（Beleg.*P（Position/,
			);
			assert.match(
				await review.locator(".root-example").innerText(),
				/00010.*00020/,
			);
			await hearWord(
				page,
				review,
				"Positionsnummer des Einkaufsbelegs",
				mobile,
			);
			assert.equal(await review.locator(".memory-note").count(), 0);
			await page.goto(new URL("code-desk/?lexicon=", site).href);
			await page.getByRole("link", { name: "ドイツ語の単語で遊ぶ" }).click();
			await page.locator("#start:enabled").waitFor();
			assert.match(await page.locator("#range").innerText(), /48 問/);
			await page.locator("input[value=now]").check();
			await page.locator("#start:enabled").click();
			await page.locator("#question[data-card]").waitFor();
			const seenWords = new Set(),
				seenTasks = new Set();
			for (let i = 0; i < 8; i++) {
				const c = await page.evaluate(() =>
					dispatchCards.find(
						(card) =>
							card.id === document.getElementById("question").dataset.card,
					),
				);
				seenWords.add(c.word.german);
				seenTasks.add(c.wordTask);
				if (c.wordTask === "read") {
					await hearWord(
						page,
						page.locator("#spoken-prompt"),
						c.word.german,
						mobile,
					);
					assert.ok(
						(await choices.locator("button").allTextContents()).every((text) =>
							text.includes("（"),
						),
					);
					await answer.fill(i === 0 ? c.word.japanese : c.word.english);
					await answer.press("Enter");
				} else {
					assert.equal(await page.locator("#spoken-prompt button").count(), 0);
					if (c.wordTask === "apply") assert.ok(c.question.includes("□"));
					await choices
						.getByRole("button", { name: c.answer, exact: true })
						.click();
				}
				await page.locator("#feedback[data-result=hit]").waitFor();
				assert.ok((await review.locator(".word-detail a").count()) >= 2);
				assert.ok(
					(await review.locator(".word-detail mark").allTextContents()).every(
						(text) => text.toLowerCase() === c.word.german.toLowerCase(),
					),
				);
				await next.click();
			}
			assert.equal(seenWords.size, 8);
			assert.equal(seenTasks.size, 3);
			await page.goto(new URL("code-desk/?practice=table-field", site).href);
			await page.locator("#start:enabled").click();
			await page.locator("#question[data-card]").waitFor();
			const tableCases = new Set(),
				fieldDirections = new Set(),
				tableDirections = new Set();
			for (let i = 0; i < 8; i++) {
				const c = await page.evaluate(() =>
					dispatchCards.find(
						(card) =>
							card.id === document.getElementById("question").dataset.card,
					),
				);
				tableCases.add(c.id);
				const prompt = [
					await page.locator("#topic").innerText(),
					await page.locator("#question").getAttribute("aria-label"),
				].join(" ");
				assert.ok(!prompt.includes(c.answer));
				if (!c.tableCode) {
					tableDirections.add(c.kind);
					assert.doesNotMatch(prompt, /□|BUKRS|MATNR|BUDAT|BSCHL|右側|左側/);
				} else fieldDirections.add(c.kind);
				await answer.fill(c.answer);
				await answer.press("Enter");
				await page.locator("#feedback[data-result=hit]").waitFor();
				if (c.tableCode) {
					const table = await page.evaluate(
						(code) => rootsByCode.get(code),
						c.tableCode,
					);
					assert.match(await tablePanel.innerText(), new RegExp(table.english));
					assert.ok(
						await tablePanel
							.getByRole("button", {
								name: table.german + " のドイツ語の発音を聞く",
								exact: true,
							})
							.isVisible(),
					);
				} else assert.equal(await tablePanel.count(), 0);
				await next.click();
			}
			assert.equal(tableCases.size, 8);
			assert.equal(fieldDirections.size, 2);
			assert.equal(tableDirections.size, 2);
			await page.goto(new URL("code-desk/?practice=meaning", site).href);
			await page.locator("#start:enabled").click();
			const recallKinds = new Set();
			let pairedCode;
			for (let i = 0; i < 8; i++) {
				await page
					.locator(
						i % 2 === 0
							? '#question[data-card^="meaning-de/"]'
							: '#question[data-card^="meaning-code/"]',
					)
					.waitFor();
				const card = await page.evaluate(() => {
					const current = dispatchCards.find(
						(c) => c.id === document.querySelector("#question").dataset.card,
					);
					return { ...current, root: rootsByCode.get(current.rootCode) };
				});
				assert.ok(card.question.includes(card.root.english));
				assert.ok(card.question.includes(card.root.japanese));
				const german = i % 2 === 0;
				assert.equal(card.direction, german ? "meaning-de" : "meaning-code");
				if (german) pairedCode = card.rootCode;
				else assert.equal(card.rootCode, pairedCode);
				recallKinds.add(card.root.kind);
				await page.locator("#root-hint").click();
				assert.equal(
					await page.locator("#root-clue button").count(),
					german ? 0 : 1,
				);
				await answer.fill(german ? card.aliases[0] : card.answer);
				await answer.press("Enter");
				await page.locator("#feedback[data-result=hit]").waitFor();
				if (german) {
					assert.equal(await review.locator("code").count(), 0);
					assert.match(await review.innerText(), /次はこの業務名/);
				} else {
					assert.ok((await review.innerText()).includes(card.rootCode));
				}
				await next.click();
			}
			for (const kind of ["T-code", "表", "列"])
				assert.ok(recallKinds.has(kind));
			assert.deepEqual(errors, []);
			assert.deepEqual(violations, []);
			await context.close();
		}
		console.log(
			"Code Desk passed on desktop and touch, including the 2 s boundary, manual hints, persistent counts, weak-only rounds, difficulty filters and sourced explanations.",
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
