const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const b = await launchBrowser(),
		server = process.env.ACADEMY_URL ? null : await serve();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const ctx = await b.newContext({
			viewport: { width: 320, height: 740 },
			hasTouch: true,
		});
		const p = await ctx.newPage(),
			other = await ctx.newPage(),
			errors = [];
		for (const page of [p, other])
			page.on("pageerror", (e) => errors.push(e.message));
		await Promise.all([p.goto(url), other.goto(url + "?company=H001")]);
		async function run(page, raw) {
			const field = page.getByRole("combobox", {
				name: "取引コード",
				exact: true,
			});
			await field.fill(raw);
			await field.press("Enter");
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
		}
		const register = (page) => page.locator(".pool-register");
		async function enter(page, ref, from, to, target = "66000", max = "35000") {
			const r = register(page);
			await r.getByLabel("契約参照").fill(ref);
			await r.getByLabel("有効開始日").fill(from);
			await r.getByLabel("有効終了日").fill(to);
			await r.getByLabel("子口座の目標残高").fill(target);
			await r.getByLabel("一回の上限").fill(max);
		}
		const save = (page) =>
			register(page).getByRole("button", { name: "契約を登録" }).press("Enter");
		await run(p, "F3266A 2026-10-31");
		await enter(p, "OCT-26", "2026-10-01", "2026-10-31", "20000", "0");
		await save(p);
		await register(p).getByText("OCT-26 の契約条件を記録しました。").waitFor();
		await enter(p, "NOV-26", "2026-10-31", "2026-11-30");
		await save(p);
		await register(p)
			.getByText(/OCT-26 と重なり/)
			.waitFor();
		await register(p).getByLabel("有効開始日").fill("2026-11-01");
		await register(p).getByLabel("契約の振替方向").selectOption("down");
		await register(p).getByLabel("一回の下限").fill("10000");
		await save(p);
		await register(p).getByText("NOV-26 の契約条件を記録しました。").waitFor();
		await run(other, "F3265 2026-10-31");
		const proposal = other.locator(".cash-proposal"),
			out = proposal.locator(".proposal-result");
		await out.getByText(/登録条件を適用.*OCT-26.*変更 1/).waitFor();
		await run(other, "F3265 2026-11-01");
		await out.getByText(/登録条件を適用.*NOV-26.*変更 2/).waitFor();
		assert.equal(await proposal.getByLabel("一回の上限").inputValue(), "35000");
		await proposal.getByLabel("契約の振替方向").selectOption("both");
		await proposal.getByRole("button", { name: /振替案を計算/ }).press("Enter");
		await out.getByText("仮条件による試算").waitFor();
		await register(p)
			.getByRole("button", { name: "NOV-26 を改定" })
			.press("Enter");
		await register(p).getByLabel("一回の上限").fill("40000");
		await register(p)
			.getByRole("button", { name: "変更を記録" })
			.press("Enter");
		await out.getByText(/契約台帳が更新/).waitFor();
		await proposal.getByRole("button", { name: /振替案を計算/ }).press("Enter");
		await out.getByText(/有効な契約条件が変わり/).waitFor();
		await proposal
			.getByRole("button", { name: "基準日の登録条件を再読込" })
			.press("Enter");
		await out.getByText(/登録条件を適用.*NOV-26.*変更 3/).waitFor();
		await run(other, "F3265 2026-12-01");
		await out.getByText("仮条件による試算").waitFor();
		await run(other, "F3266A 2026-11-30");
		await register(other).locator("summary").tap();
		assert.match(await register(other).innerText(), /上限\s+35000 → 40000/);
		assert.ok(
			await other.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await register(other).getByRole("link", { name: "有効期間" }).tap();
		await other
			.locator("#term-content h3")
			.filter({ hasText: "validity period" })
			.waitFor();
		await other.keyboard.press("Escape");
		await register(other)
			.getByRole("button", { name: "NOV-26 を改定" })
			.press("Enter");
		await register(p)
			.getByRole("button", { name: "NOV-26 を改定" })
			.press("Enter");
		await register(p).getByLabel("一回の上限").fill("45000");
		await register(other).getByLabel("一回の上限").fill("50000");
		await register(p)
			.getByRole("button", { name: "変更を記録" })
			.press("Enter");
		await register(other)
			.getByRole("button", { name: "変更を記録" })
			.press("Enter");
		await register(other)
			.getByText(/別の画面で変更/)
			.waitFor();
		assert.equal(
			await register(other).getByLabel("一回の上限").inputValue(),
			"50000",
		);
		await other.reload();
		await register(other)
			.getByText("NOV-26　適用中", { exact: true })
			.waitFor();
		await register(other).locator("summary").tap();
		assert.match(await register(other).innerText(), /上限\s+40000 → 45000/);
		assert.doesNotMatch(await register(other).innerText(), /50000/);
		// A second writer races to enroll the same date range under a different reference.
		await Promise.all([
			enter(p, "DEC-A", "2026-12-01", "2026-12-31"),
			enter(other, "DEC-B", "2026-12-01", "2026-12-31"),
		]);
		await Promise.all([save(p), save(other)]);
		await Promise.all(
			[p, other].map((page) =>
				page.waitForFunction(() =>
					/DEC-[AB] の契約条件を記録|DEC-[AB] と重なり/.test(
						document.querySelector(".pool-register").innerText,
					),
				),
			),
		);
		await run(p, "F3266A 2026-12-01");
		assert.equal(await register(p).locator("article").count(), 3);
		assert.equal(
			await register(p).locator("summary").innerText(),
			"変更履歴　5件",
		);
		assert.deepEqual(errors, []);
		console.log(
			"Contract validity boundaries, history, proposed vs registered terms, stale edits, overlapping concurrent inserts, cross-company reuse, mobile and reload passed.",
		);
	} finally {
		await b.close();
		server?.close();
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
