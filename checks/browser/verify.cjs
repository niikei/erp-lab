const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { chromium } = require("playwright-core");

const root = path.resolve(__dirname, "../..");
const binary = path.join(root, "target/debug/erp");
const cli = (...args) =>
	execFileSync(binary, args, { cwd: root, encoding: "utf8" });

async function workbench(browser, db, sources, test) {
	cli("init", db);
	for (const source of sources) cli("run", db, source);
	const server = spawn(binary, ["serve", db, "0"], {
		cwd: root,
		stdio: ["ignore", "pipe", "inherit"],
	});
	const exit = once(server, "exit");
	const output = createInterface({ input: server.stdout });
	let page;
	try {
		const [line] = await once(output, "line", {
			signal: AbortSignal.timeout(10000),
		});
		const address = line.trim().split(/\s+/).at(-1);
		assert.match(address, /^http:\/\/127\.0\.0\.1:\d+$/);
		page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.goto(address);
		await test(page, address);
		assert.deepEqual(errors, []);
	} finally {
		output.close();
		server.kill();
		if (page) await page.close();
		await exit;
	}
}

async function readManufacturing(page, address) {
	await page.getByRole("button", { name: /Work in process.*40,000/ }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("button", { name: "MAT", exact: true }).click();
	await dialog.getByRole("button", { name: "JOB", exact: true }).click();
	await dialog.getByRole("heading", { name: "伝票 JOB" }).waitFor();
	await dialog.getByRole("button", { name: "閉じる" }).click();
	await page.getByRole("button", { name: "試算表・財務諸表" }).click();
	await page.getByLabel("帳票").selectOption("fsv");
	await page.getByRole("button", { name: "A.STOCK", exact: true }).click();
	await dialog.getByRole("button", { name: "1210", exact: true }).click();
	await dialog.getByRole("heading", { name: "科目 1210" }).waitFor();
	await dialog.getByRole("button", { name: "MAT", exact: true }).waitFor();
	await dialog.getByRole("button", { name: "閉じる" }).click();
	await page.goto(address + "/reference.html#app-f2223");
	await page
		.getByRole("heading", { name: "Reset Cleared Items", exact: true })
		.waitFor();
	await page
		.getByRole("link", { name: "入金済みの請求が督促候補に残る" })
		.click();
	await page
		.getByRole("heading", { name: "A paid invoice appears in dunning" })
		.waitFor();
	await page.goBack();
	await page
		.getByRole("heading", { name: "Reset Cleared Items", exact: true })
		.waitFor();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.locator("#q").fill("a new debit item for 40");
	await page
		.getByRole("heading", { name: "residual item", exact: true })
		.waitFor();
	assert.match(
		await page.locator("article .example-en[lang=en]").textContent(),
		/invoice for 100/,
	);
	assert.match(
		await page.locator("article .example-ja").textContent(),
		/借方40/,
	);
	await page
		.getByRole("link", { name: "会話 · 一部入金後、どの明細を残すか" })
		.click();
	await page
		.getByRole("heading", { name: "Which item stays open?", exact: true })
		.waitFor();
	assert.equal(await page.locator(".turn").count(), 3);
	await page.locator("#group").selectOption("dialogue");
	await page.locator("#q").fill("F5903");
	await page.getByRole("heading", { name: "SAP 表示 · F5 903" }).waitFor();
	assert.match(await page.locator("#detail").innerText(), /決算担当/);
	await page
		.getByRole("link", { name: "F2293　Manage Posting Periods" })
		.click();
	await page
		.getByRole("heading", { name: "Manage Posting Periods", exact: true })
		.waitFor();
	await page.locator("#q").fill("借越");
	assert.ok((await page.locator("#list button").count()) > 0);
	assert.match(page.url(), /#case-statement-assignment$/);
	assert.ok(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	);
	const pdf = await page.locator("article .jump").getAttribute("href");
	assert.match(pdf, /^pdf\/erp-lab\.pdf#page=\d+$/);
	const response = await page.request.get(new URL(pdf, page.url()).href);
	assert.equal(response.status(), 200);
	assert.equal((await response.body()).subarray(0, 5).toString(), "%PDF-");
}

async function query(page, address, route, params) {
	if (address)
		return (await page.request.get(address + route, { params })).json();
	return page.evaluate(
		async ([route, params]) =>
			(await import("./transport.js")).api(route, params),
		[route, params],
	);
}

async function postVoucher(page, address, voucher) {
	const form = page.locator("form.form");
	const [date, id, action, ...args] = voucher.split(/\s+/);
	await form
		.getByRole("combobox", { name: "取引", exact: true })
		.selectOption(action);
	await form.getByLabel(/Posting date/).fill(date);
	await form.getByLabel(/Document ID/).fill(id);
	const fields = form.locator(".fields").nth(1).locator("input,select");
	const count = await fields.count();
	for (let i = 0; i < Math.min(count, args.length); i++) {
		const field = fields.nth(i),
			value = i === count - 1 ? args.slice(i).join(" ") : args[i];
		if (await field.evaluate((n) => n.tagName === "SELECT"))
			await field.selectOption(value);
		else await field.fill(value);
	}
	await form.getByRole("button", { name: "転記をシミュレート" }).click();
	await form.getByText("シミュレーション結果", { exact: true }).waitFor();
	const afterPreview = await query(page, address, "/api/documents", {
		day: date,
		q: id,
	});
	assert.equal(afterPreview.count, 0);
	await form.getByRole("button", { name: "帳簿に転記" }).click();
	await form.getByRole("button", { name: "伝票 " + id + " を照会" }).waitFor();
}
async function sitExam(page, address) {
	await page.getByRole("button", { name: "伝票を転記", exact: true }).click();
	const vouchers = readFileSync(
		path.join(root, "exam/answers/solution.erp"),
		"utf8",
	)
		.trim()
		.split("\n");
	for (const voucher of vouchers) await postVoucher(page, address, voucher);
}
async function paySupplier(page, address) {
	await page.getByRole("button", { name: "債権・債務", exact: true }).click();
	await page.getByLabel("帳票").selectOption("payment-history");
	await page.getByRole("button", { name: "RUN.2", exact: true }).click();
	const dialog = page.getByRole("dialog");
	await dialog
		.getByRole("columnheader", { name: "Credit · 貸方", exact: true })
		.waitFor();
	await dialog.getByRole("button", { name: "CN", exact: true }).waitFor();
	await dialog.getByRole("button", { name: "閉じる" }).click();
	await page.getByRole("button", { name: "伝票を転記", exact: true }).click();
	await postVoucher(
		page,
		address,
		"2026-05-01 MAYPLAN pay-propose PINE 2026-05-12",
	);
	await postVoucher(page, address, "2026-05-01 MAYRUN pay-run MAYPLAN");
	const trace = await page.request.get(address + "/api/trace", {
		params: { id: "MAYRUN", day: "2026-05-01" },
	});
	assert.ok(
		(await trace.json()).entries.rows.some(
			(r) => r[1] === "MAYRUN.1" && r.at(-1) === "-4000",
		),
	);
}

async function allocatePlantCosts(page, address) {
	await page.getByRole("button", { name: "伝票を転記", exact: true }).click();
	const form = page.locator("form.form");
	const kind = form.getByRole("combobox", { name: "取引", exact: true });
	await kind.selectOption("journal");
	await form.getByLabel(/Posting date/).fill("2026-08-03");
	await form.getByLabel(/Document ID/).fill("POWER-AUG");
	await form.getByLabel("証憑番号", { exact: true }).fill("E-08");
	await form.getByLabel("証憑日", { exact: true }).fill("2026-08-02");
	await form.getByLabel("借方科目").selectOption("5100.UTIL");
	await form.getByLabel("借方金額").fill("7");
	await form.getByLabel("貸方金額").fill("7");
	await form.getByRole("button", { name: "転記をシミュレート" }).click();
	await form.getByText("UTIL", { exact: true }).waitFor();
	await form.getByRole("button", { name: "帳簿に転記" }).click();
	await form.getByRole("button", { name: "伝票 POWER-AUG を照会" }).waitFor();
	await kind.selectOption("distribute");
	await form.getByLabel(/Posting date/).fill("2026-08-04");
	await form.getByLabel(/Document ID/).fill("METER-AUG");
	await form.getByLabel("元の仕訳伝票").fill("POWER-AUG");
	await form.getByLabel("元の行番号").fill("1");
	await form.getByLabel(/受取センタ/).fill("ASSY 2 PACK 1");
	await form.getByRole("button", { name: "転記をシミュレート" }).click();
	await form.getByText("ASSY", { exact: true }).waitFor();
	await form.getByRole("button", { name: "帳簿に転記" }).click();
	await form.getByRole("button", { name: "伝票 METER-AUG を照会" }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("heading", { name: "原価センタへの割当" }).waitFor();
	await dialog.getByRole("button", { name: "POWER-AUG", exact: true }).click();
	await dialog.getByRole("heading", { name: "伝票 POWER-AUG" }).waitFor();
	await dialog.getByRole("button", { name: "閉じる" }).click();
	await page.getByRole("button", { name: "製造・在庫", exact: true }).click();
	await page.getByLabel("帳票").selectOption("center-actuals");
	const assembly = page
		.getByRole("row")
		.filter({ has: page.getByText("ASSY", { exact: true }) });
	await assembly.getByRole("cell", { name: "5", exact: true }).waitFor();
	await assembly.getByRole("cell", { name: "5,005", exact: true }).waitFor();
	await page.getByLabel("帳票").selectOption("distribution");
	await page.getByLabel("配賦伝票", { exact: true }).selectOption("METER");
	const flow = page.locator(".center-flow");
	await flow.getByText("比率 1　¥1,667", { exact: true }).waitFor();
	await flow.getByRole("button", { name: "PACK", exact: true }).click();
	await dialog.getByRole("heading", { name: "原価センタ PACK" }).waitFor();
	await dialog.getByRole("button", { name: "METER", exact: true }).click();
	await dialog.getByRole("heading", { name: "伝票 METER" }).waitFor();
	await dialog.getByRole("button", { name: "閉じる" }).click();
	await page.setViewportSize({ width: 390, height: 844 });
	assert.ok(await flow.evaluate((el) => el.scrollWidth <= el.clientWidth));
}

async function receiveBankFile(page, address) {
	await page.getByRole("button", { name: "決算レビュー", exact: true }).click();
	await page.getByLabel("帳票").selectOption("bank-files");
	let form = page.locator("form.form");
	await form.getByLabel("取込日").fill("2026-06-04");
	const bankFile = form.getByLabel("camt.053.001.08 ファイル");
	await bankFile.setInputFiles({
		name: "oversized.xml",
		mimeType: "application/xml",
		buffer: Buffer.alloc(2 * 1024 * 1024 + 1),
	});
	await form.getByRole("button", { name: "明細をプレビュー" }).click();
	await form.getByText("教材で読み込める XML は2 MiBまでです。").waitFor();
	await bankFile.setInputFiles(path.join(root, "cases/bank-day.xml"));
	await form.getByRole("button", { name: "明細をプレビュー" }).click();
	await form.getByText("プレビュー · 帳簿保存前").waitFor();
	await form.getByText("REF-FEE-611", { exact: true }).waitFor();
	const prior = await query(page, address, "/api/report", {
		day: "2026-06-04",
		name: "bank-files",
	});
	assert.equal(prior.rows.length, 0);
	await form.getByRole("button", { name: "銀行明細を取り込む" }).click();
	await page
		.getByText("取り込みました。 BS-2026-06-03-63", { exact: true })
		.waitFor();
	await page
		.getByRole("button", { name: "BS-2026-06-03-63.1", exact: true })
		.click();
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "BS-2026-06-03-63", exact: true })
		.waitFor();
}

async function main() {
	const folder = mkdtempSync(path.join(tmpdir(), "erp-browser-"));
	const browser = await chromium.launch(
		process.env.ERP_LAB_BROWSER
			? { executablePath: process.env.ERP_LAB_BROWSER, headless: true }
			: { channel: "chrome", headless: true },
	);
	try {
		await workbench(
			browser,
			path.join(folder, "cycle.db"),
			["cases/month-one.erp", "cases/month-two.erp"],
			readManufacturing,
		);
		await workbench(
			browser,
			path.join(folder, "payment.db"),
			["cases/payment-run.erp"],
			paySupplier,
		);
		await workbench(
			browser,
			path.join(folder, "camt.db"),
			["cases/bank-file-books.erp"],
			receiveBankFile,
		);
		await workbench(
			browser,
			path.join(folder, "centers.db"),
			["cases/plant-services.erp"],
			allocatePlantCosts,
		);
		const db = path.join(folder, "exam.db");
		await workbench(browser, db, ["exam/starter.erp"], sitExam);
		const grade = execFileSync(
			"python3",
			["exam/grade.py", db, "--erp", binary],
			{ cwd: root, encoding: "utf8" },
		);
		assert.match(grade, /^100\/100$/m);
		console.log(
			"Chromium: manufacturing, financial statement drill-down, dictionary, PDF, supplier payment run, bank statement file, cost center distribution and ten monthly exam postings verified (100/100).",
		);
	} finally {
		await browser.close();
		rmSync(folder, { recursive: true, force: true });
	}
}
module.exports = {
	query,
	postVoucher,
	sitExam,
	receiveBankFile,
	allocatePlantCosts,
};
if (require.main === module)
	main().catch((error) => {
		console.error(error);
		process.exitCode = 1;
	});
