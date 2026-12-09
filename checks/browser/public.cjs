const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { chromium, firefox, webkit } = require("playwright-core");
const { observePolicy, checkDocumentPolicy } = require("./document-policy.cjs");
const {
	query,
	postVoucher,
	sitExam,
	receiveBankFile,
	allocatePlantCosts,
} = require("./verify.cjs");
const root = path.resolve(__dirname, "../..");
const binary = path.join(root, "target/debug/erp");

async function serve(dir = path.join(root, "target/reading")) {
	const types = {
		".html": "text/html",
		".js": "text/javascript",
		".mjs": "text/javascript",
		".css": "text/css",
		".wasm": "application/wasm",
		".json": "application/json",
		".pdf": "application/pdf",
	};
	const server = http.createServer((req, res) => {
		const pathname = new URL(req.url, "http://localhost").pathname;
		const match = /^\/erp-lab\/([\w/.\-]*)$/.exec(pathname);
		const file =
			match &&
			path.join(dir, match[1], pathname.endsWith("/") ? "index.html" : "");
		if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
			res.writeHead(404).end();
			return;
		}
		res.writeHead(200, {
			"Content-Type": types[path.extname(file)] || "application/octet-stream",
		});
		fs.createReadStream(file).pipe(res);
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	return server;
}

async function openCase(page, site, name, report, day) {
	const url = new URL("lab/", site);
	url.searchParams.set("case", name);
	if (report) url.searchParams.set("report", report);
	if (day) url.searchParams.set("day", day);
	await page.goto(url.href);
	await page.waitForFunction(
		() =>
			document.querySelector("#menu button:enabled") ||
			document.querySelector("#notice")?.textContent,
	);
	assert.equal(await page.locator("#notice").textContent(), "");
	await page.locator('#content[aria-busy="false"]').waitFor();
	assert.equal(await page.locator("#exercise").inputValue(), name);
}

async function post(page, id, value) {
	return page.evaluate(
		async ([id, value]) => {
			const { api } = await import("./transport.js");
			return await api(
				"/api/post",
				{},
				{ body: JSON.stringify(["2027-01-01", id, "expense", value]) },
			).catch((error) => ({ rejected: error.message }));
		},
		[id, value],
	);
}

async function glHistory(page, site) {
	const url = new URL("lab/", site);
	url.search = new URLSearchParams({
		case: "gl-clearing",
		report: "gl-items",
		account: "2100",
		status: "CLEARED",
		day: "2026-08-01",
		po: "PO-A",
	});
	await page.goto(url.href);
	const content = page.locator("#content");
	const rows = content.locator("tbody tr");
	await rows.first().waitFor();
	assert.equal(await rows.count(), 5);
	await rows
		.first()
		.getByRole("button", { name: "CLR-A", exact: true })
		.press("Enter");
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("button", { name: "BILL-A3", exact: true }).waitFor();
	assert.doesNotMatch(await dialog.innerText(), /RESET-A|CLR-A2/);
	await dialog.getByRole("button", { name: "閉じる" }).press("Enter");
	await page.locator("#day").fill("2026-08-03");
	await content.getByLabel("状態").selectOption("OPEN");
	await content
		.getByRole("button", { name: "照会", exact: true })
		.press("Enter");
	await rows
		.first()
		.getByRole("button", { name: "RESET-A", exact: true })
		.waitFor();
	assert.equal(await rows.count(), 5);
	await content.getByLabel("転記日（開始）").fill("2026-07-21");
	await content
		.getByRole("button", { name: "照会", exact: true })
		.press("Enter");
	await content
		.locator("tr")
		.getByRole("button", { name: "BILL-A3", exact: true })
		.waitFor();
	assert.equal(await rows.count(), 1);
}
async function compareStatements(page, site) {
	const address = new URL("lab/", site);
	address.search = new URLSearchParams({
		case: "bank-presentation",
		report: "fsv",
		day: "2027-01-04",
		compare: "2026-12-31",
	});
	await page.goto(address.href);
	const row = (code) =>
		page
			.locator("#content tr")
			.filter({ has: page.getByRole("button", { name: code, exact: true }) });
	await row("L.OD")
		.getByRole("button", { name: "20,000", exact: true })
		.press("Enter");
	const dialog = page.getByRole("dialog");
	const action = (name) =>
		dialog.getByRole("button", { name, exact: true }).press("Enter");
	assert.match(
		await page.locator("#detail-type").innerText(),
		/0L.*2026-12-31/,
	);
	await action("1000");
	await action("2026-12");
	await action("RENT");
	assert.match(await page.locator("#detail-type").innerText(), /2026-12-31/);
	await dialog.getByRole("button", { name: /前の照会/ }).press("Enter");
	await dialog.getByRole("button", { name: "RENT", exact: true }).waitFor();
	assert.doesNotMatch(await dialog.innerText(), /BUYER/);
	await action("閉じる");
	await row("SYS.BF")
		.getByRole("button", { name: "-120,000", exact: true })
		.press("Enter");
	await action("5100");
	await dialog.getByRole("button", { name: "RENT", exact: true }).waitFor();
	assert.match(await page.locator("#detail-type").innerText(), /2026-12-31/);
	await action("閉じる");
	address.search = new URLSearchParams({
		case: "management-ledger",
		report: "fsv",
		day: "2026-11-30",
		compare: "2026-11-30",
		ledger: "MG",
		comparison_ledger: "0L",
	});
	await page.goto(address.href);
	assert.match(
		await row("SYS.PL").innerText(),
		/32,500[\s\S]*40,000[\s\S]*-7,500/,
	);
}
async function sameLedger(context, page, site) {
	const other = await context.newPage();
	await Promise.all([
		openCase(page, site, "empty"),
		openCase(other, site, "empty"),
	]);
	const puts = await Promise.all([
		post(page, "FROM-A", "7"),
		post(other, "FROM-B", "5"),
	]);
	assert.ok(puts.every((r) => r.posted));
	const repeat = await Promise.all([
		post(page, "SHARED", "11"),
		post(other, "SHARED", "11"),
	]);
	assert.deepEqual(repeat.map((r) => r.posted).sort(), [false, true]);
	const conflict = await Promise.all([
		post(page, "CONFLICT", "2"),
		post(other, "CONFLICT", "3"),
	]);
	assert.equal(conflict.filter((r) => r.rejected).length, 1);
	assert.match(
		conflict.find((r) => r.rejected).rejected,
		/different|already|conflict/i,
	);
	await page.reload();
	const docs = await query(page, null, "/api/documents", { day: "2027-01-01" });
	assert.deepEqual(docs.rows.map((row) => row[1]).sort(), [
		"CONFLICT",
		"FROM-A",
		"FROM-B",
		"SHARED",
	]);
	await other.close();
}

async function supplierAdvance(page, site) {
	await openCase(page, site, "supplier-advance", "advances", "2026-09-15");
	await page.getByRole("button", { name: "DP1", exact: true }).first().click();
	await page
		.getByRole("dialog")
		.getByText("advance-pay", { exact: true })
		.first()
		.waitFor();
	await page.getByRole("button", { name: "閉じる" }).click();
	await page.getByRole("button", { name: "伝票を転記", exact: true }).click();
	for (const line of [
		"2026-10-01 Q-Z advance-request ALLOY CAST-119 2026-10-08 2700",
		"2026-10-01 PRE-Z advance-pay Q-Z 2000",
		"2026-10-01 MAN-Z advance-direct ALLOY TEST-120 1700",
		"2026-10-01 BILL-Z ap-invoice ALLOY INV120 2026-10-01 2026-10-09 2400",
		"2026-10-01 APPLY-Z advance-apply PRE-Z BILL-Z 1500",
		"2026-10-01 REF-Z advance-refund MAN-Z 300",
		"2026-10-01 PAY-Z pay BILL-Z APPLY-Z",
	])
		await postVoucher(page, null, line);
	const { rows } = await query(page, null, "/api/report", {
		name: "advances",
		day: "2026-10-01",
	});
	assert.deepEqual(rows.find((r) => r[0] === "PRE-Z").slice(-4), [
		"2000",
		"1500",
		"0",
		"500",
	]);
	assert.deepEqual(rows.find((r) => r[0] === "MAN-Z").slice(-4), [
		"1700",
		"0",
		"300",
		"1400",
	]);
}
async function markExam(page, points, annual = false) {
	await page
		.getByRole("button", { name: annual ? "年度決算を採点" : "月次試験を採点" })
		.click();
	const panel = page.locator("#exam-marks");
	await panel
		.locator("strong")
		.waitFor({ timeout: 60000 })
		.catch(async (e) => {
			throw new Error((await panel.innerText()) + " / " + e.message);
		});
	assert.equal(await panel.locator("strong").innerText(), points + " / 100");
	assert.equal(await panel.locator("li").count(), annual ? 6 : 7);
}
async function annualExam(page, site, folder) {
	await openCase(page, site, "year-end-17821");
	await page.getByRole("button", { name: "別の年度決算に挑戦" }).click();
	await page.waitForURL((u) => u.searchParams.get("case") !== "year-end-17821");
	await page
		.locator("#menu button:enabled")
		.first()
		.waitFor({ timeout: 60000 });
	const key = new URL(page.url()).searchParams.get("case");
	assert.match(key, /^year-end-[1-9][0-9]*$/);
	const seed = key.slice("year-end-".length);
	const native = path.join(folder, "annual");
	execFileSync(
		"python3",
		["exam/year_end.py", "start", native, "--seed", seed, "--erp", binary],
		{ cwd: root },
	);
	const solution = execFileSync(
		"python3",
		["exam/year_end.py", "answer", native, "--erp", binary],
		{ cwd: root, encoding: "utf8" },
	)
		.trim()
		.split("\n");
	await page.locator("#exam-evidence summary").click();
	const first = await page.locator("#exam-evidence dd").first().textContent();
	assert.ok(
		fs.readFileSync(path.join(native, "evidence.md"), "utf8").includes(first),
	);
	const baseline = spawnSync(
		"python3",
		["exam/year_end.py", "grade", native, "--erp", binary],
		{ cwd: root, encoding: "utf8" },
	);
	assert.equal(baseline.status, 1);
	const partial = Number(baseline.stdout.match(/^(\d+)\/100$/m)[1]);
	await markExam(page, partial, true);
	await page.getByRole("button", { name: "伝票を転記", exact: true }).click();
	for (const [i, voucher] of solution.entries()) {
		await postVoucher(page, null, voucher);
		if (i === 0)
			assert.equal(
				(
					await query(page, null, "/api/documents", {
						day: "2026-12-20",
						q: "PART",
					})
				).count,
				1,
			);
	}
	await markExam(page, 100, true);
	const next = page.waitForEvent("download");
	await page.getByRole("button", { name: "SQLite 帳簿を保存" }).click();
	const result = await next;
	assert.equal(result.suggestedFilename(), key + ".db");
	await result.saveAs(path.join(native, "ledger.db"));
	assert.match(
		execFileSync(
			"python3",
			["exam/year_end.py", "grade", native, "--erp", binary],
			{ cwd: root, encoding: "utf8" },
		),
		/^100\/100$/m,
	);
	await page.locator("#exercise").selectOption("empty");
	await page.waitForURL("**/?case=empty");
	await page.locator("#exercise").selectOption(key);
	await page.waitForURL((u) => u.searchParams.get("case") === key);
	await markExam(page, 100, true);
}
async function exchangeLedger(page, folder) {
	const file = path.join(folder, "from-native.db");
	fs.writeFileSync(
		file,
		require("node:zlib").gunzipSync(
			fs.readFileSync(
				path.join(root, "checks/fixtures/schema17-expense.db.gz"),
			),
		),
	);
	const attach = page.getByLabel("SQLite 帳簿を開く");
	const oversized = path.join(folder, "oversized.db");
	fs.writeFileSync(oversized, "");
	fs.truncateSync(oversized, 64 * 1024 * 1024 + 1);
	await attach.setInputFiles(oversized);
	await page.getByRole("status").filter({ hasText: "64 MiBまで" }).waitFor();
	await attach.setInputFiles({
		name: "wrong.db",
		mimeType: "application/octet-stream",
		buffer: Buffer.from("not a database"),
	});
	await page
		.getByRole("status")
		.filter({ hasText: "SQLite 帳簿を選んでください" })
		.waitFor();
	await attach.setInputFiles(file);
	await page.waitForURL(/case=file-[0-9a-f]{64}/);
	const key = new URL(page.url()).searchParams.get("case");
	assert.equal(
		(
			await query(page, null, "/api/documents", {
				day: "2027-01-01",
				q: "NATIVE",
			})
		).count,
		1,
	);
	assert.equal((await post(page, "IN-BROWSER", "8")).posted, true);
	await page.locator("#exercise").selectOption("empty");
	await page.waitForURL("**/?case=empty");
	await page.getByLabel("SQLite 帳簿を開く").setInputFiles(file);
	await page.waitForURL((url) => url.searchParams.get("case") === key);
	assert.equal(
		(await query(page, null, "/api/documents", { day: "2027-01-01" })).count,
		2,
	);
	const next = page.waitForEvent("download");
	await page.getByRole("button", { name: "SQLite 帳簿を保存" }).click();
	const result = await next;
	assert.equal(result.suggestedFilename(), "from-native.db");
	const returned = path.join(folder, "returned.db");
	await result.saveAs(returned);
	assert.match(
		execFileSync(binary, ["report", returned, "2027-01-01", "trial"], {
			encoding: "utf8",
		}),
		/5100\tOperating expenses\t39\t0\t39\t0/,
	);
	assert.equal(
		execFileSync(
			"python3",
			[
				"-c",
				"import sqlite3,sys; print(sqlite3.connect(sys.argv[1]).execute('PRAGMA user_version').fetchone()[0])",
				file,
			],
			{ encoding: "utf8" },
		).trim(),
		"17",
	);
}

async function launchBrowser() {
	const engine = { chromium, firefox, webkit }[
		process.env.ERP_LAB_ENGINE || "chromium"
	];
	assert.ok(engine, "expected chromium, firefox or webkit");
	return engine.launch(
		process.env.ERP_LAB_BROWSER
			? { executablePath: process.env.ERP_LAB_BROWSER, headless: true }
			: {
					...(engine === chromium ? { channel: "chrome" } : {}),
					headless: true,
				},
	);
}
async function main() {
	const folder = fs.mkdtempSync(path.join(tmpdir(), "erp-static-"));
	const server = process.env.ERP_LAB_SITE ? null : await serve();
	const site =
		process.env.ERP_LAB_SITE ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/";
	const browser = await launchBrowser();
	try {
		const context = await browser.newContext({
			viewport: { width: 1280, height: 900 },
			acceptDownloads: true,
		});
		const errors = [],
			network = [];
		const violations = await observePolicy(context);
		const lab = new URL("lab/", site).href;
		context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
		context.on("request", (r) => {
			const u = new URL(r.url());
			if (
				u.protocol.startsWith("http") &&
				(!u.href.startsWith(lab) ||
					u.pathname.includes("/api/") ||
					r.method() !== "GET")
			)
				network.push(r.url());
		});
		const page = await context.newPage();
		await openCase(
			page,
			site,
			"negative-posting",
			"posting-figures",
			"2027-01-31",
		);
		const negativeRow = page
			.getByRole("row")
			.filter({ has: page.getByRole("button", { name: "NEG", exact: true }) })
			.filter({ has: page.getByRole("button", { name: "5100", exact: true }) });
		await checkDocumentPolicy(page, false);
		await negativeRow.getByRole("button", { name: "NEG", exact: true }).click();
		const figures = page
			.getByRole("dialog")
			.getByRole("row")
			.filter({ hasText: "Operating expenses" });
		assert.match(await figures.innerText(), /-2,400/);
		await page.getByRole("button", { name: "閉じる" }).click();
		await page.getByRole("button", { name: "伝票を転記", exact: true }).click();
		await postVoucher(page, null, "2027-02-01 DUP-WEB expense 7");
		await postVoucher(
			page,
			null,
			"2027-02-01 NEG-WEB negative-reverse DUP-WEB DUPLICATE",
		);
		await openCase(page, site, "negative-posting", "fiscal", "2027-01-02");
		await page.getByRole("button", { name: "5100", exact: true }).click();
		const periodView = page.getByRole("dialog");
		await periodView
			.getByRole("button", { name: "2027-01", exact: true })
			.click();
		await periodView
			.getByRole("button", { name: "ORD", exact: true })
			.waitFor();
		assert.doesNotMatch(await periodView.innerText(), /DUP-A|DUP-B|NEG-WEB/);
		await periodView.getByRole("button", { name: "NEG", exact: true }).click();
		await periodView
			.getByRole("button", { name: "DUP-B", exact: true })
			.waitFor();
		await periodView.getByRole("button", { name: /前の照会/ }).click();
		await periodView
			.getByRole("button", { name: "ORD", exact: true })
			.waitFor();
		await periodView.getByRole("button", { name: "閉じる" }).click();
		await compareStatements(page, site);
		await glHistory(page, site);
		await openCase(page, site, "partial-invoices", "purchases", "2026-08-02");
		await page.getByRole("button", { name: "PO-7", exact: true }).click();
		const poDialog = page.getByRole("dialog");
		const receipts = poDialog.locator("section").filter({
			has: page.getByRole("heading", { name: "この発注の入庫・請求履歴" }),
		});
		await receipts
			.getByRole("button", { name: "AP-81", exact: true })
			.waitFor();
		assert.doesNotMatch(await receipts.innerText(), /AP-82/);
		assert.match(await receipts.innerText(), /6,750/);
		await receipts.getByRole("button", { name: "AP-81", exact: true }).click();
		await poDialog
			.getByRole("button", { name: "DOCK-1", exact: true })
			.waitFor();
		await poDialog.getByRole("button", { name: "閉じる" }).click();
		for (const [day, cancelled] of [
			["2026-08-31", false],
			["2026-09-02", true],
		]) {
			await openCase(page, site, "grir-maintenance", "grir-maintenance", day);
			await page
				.getByRole("button", { name: "MAINT-104", exact: true })
				.click();
			const entry = page.getByRole("dialog");
			await entry
				.getByRole("button", { name: "ACK-104", exact: true })
				.waitFor();
			assert.match(await entry.innerText(), /12,800/);
			assert.equal(
				await entry
					.getByRole("button", { name: "CANCEL-104", exact: true })
					.count(),
				cancelled ? 1 : 0,
			);
			await entry.getByRole("button", { name: "閉じる" }).click();
		}
		await openCase(page, site, "pool-interest", "pool-interest", "2026-09-02");
		const interest = page.getByRole("row").filter({ hasText: "INT-0831" });
		assert.equal(
			await interest
				.getByRole("button", { name: "INT-0831", exact: true })
				.count(),
			0,
		);
		await interest.getByRole("button", { name: "INT-A", exact: true }).click();
		const accrual = page.getByRole("dialog");
		await accrual
			.getByRole("button", { name: "RECEIPT", exact: true })
			.waitFor();
		assert.match(await accrual.innerText(), /362/);
		await accrual.getByRole("button", { name: "閉じる" }).click();
		await openCase(page, site, "pool-interest", "pool-interest", "2026-08-31");
		await interest.getByRole("button", { name: "INT-A", exact: true }).click();
		await accrual.getByRole("heading", { name: "伝票 INT-A" }).waitFor();
		assert.equal(
			await accrual
				.getByRole("button", { name: "RECEIPT", exact: true })
				.count(),
			0,
		);
		await accrual.getByRole("button", { name: "閉じる" }).click();
		await openCase(
			page,
			site,
			"journal-review",
			"journal-verification",
			"2026-08-01",
		);
		const approved = page.getByRole("row").filter({ hasText: "Posted" });
		await approved
			.getByRole("button", { name: "CHECK-3.GL", exact: true })
			.click();
		const postedJournal = page.getByRole("dialog");
		await postedJournal
			.getByRole("heading", { name: "伝票 CHECK-3.GL" })
			.waitFor();
		await postedJournal
			.getByRole("button", { name: "CHECK-2", exact: true })
			.waitFor();
		assert.match(await postedJournal.innerText(), /4,500/);
		await postedJournal.getByRole("button", { name: "閉じる" }).click();
		await openCase(
			page,
			site,
			"journal-review",
			"posting-periods",
			"2026-08-01",
		);
		await page.getByRole("button", { name: "JUL-CLOSE", exact: true }).click();
		await page
			.getByRole("dialog")
			.getByRole("heading", { name: "伝票 JUL-CLOSE" })
			.waitFor();
		await page.getByRole("button", { name: "閉じる" }).click();
		await openCase(
			page,
			site,
			"partner-history",
			"partner-items",
			"2026-08-01",
		);
		const historical = page
			.getByRole("row")
			.filter({ has: page.getByRole("button", { name: "AR-A", exact: true }) });
		await historical
			.getByRole("button", { name: "CLR-801", exact: true })
			.click();
		const evidence = page.getByRole("dialog");
		await evidence
			.getByRole("heading", { name: "伝票 CLR-801", exact: true })
			.waitFor();
		await evidence.getByRole("button", { name: "BANK", exact: true }).waitFor();
		assert.doesNotMatch(await evidence.innerText(), /RST-803|CLR-804/);
		await evidence.getByRole("button", { name: "閉じる" }).click();
		await openCase(page, site, "payment-run", "payment-evidence", "2026-04-11");
		const early = page.getByRole("row").filter({
			has: page.getByRole("button", { name: "B-EARLY", exact: true }),
		});
		await early.getByRole("button", { name: "CN", exact: true }).click();
		await evidence
			.getByRole("heading", { name: "伝票 CN", exact: true })
			.waitFor();
		await evidence.getByRole("button", { name: "閉じる" }).click();
		await early.getByRole("button", { name: "CLEAR-ST", exact: true }).click();
		await evidence
			.getByRole("button", { name: "RUN.2", exact: true })
			.waitFor();
		await evidence.getByRole("button", { name: "閉じる" }).click();
		await openCase(page, site, "cash-matching", "cash-matches", "2026-08-03");
		const graph = page.locator(".match-graph");
		await page.getByLabel("得意先と入金額").selectOption("AO · ¥64,000");
		assert.equal(await graph.locator(".amount-edge").count(), 4);
		await graph.getByRole("link", { name: "伝票 A-102 を照会" }).click();
		await page
			.getByRole("dialog")
			.getByRole("heading", { name: "伝票 A-102" })
			.waitFor();
		await page.getByRole("button", { name: "閉じる" }).click();
		await page.getByLabel("得意先と入金額").selectOption("YUZU · ¥12,000");
		assert.equal(await graph.locator(".named-edge").count(), 2);
		await page.getByLabel("基準日").fill("2026-08-05");
		await page.waitForFunction(
			() =>
				![...document.querySelectorAll(".allocation-body select option")].some(
					(e) => e.value === "AO · ¥64,000",
				),
		);
		await openCase(page, site, "plant-services", "distribution");
		assert.equal(await page.getByLabel("帳票").inputValue(), "distribution");
		await page
			.locator(".center-flow")
			.getByRole("button", { name: "PACK", exact: true })
			.waitFor();
		await allocatePlantCosts(page, null);
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await page.setViewportSize({ width: 1280, height: 900 });
		await supplierAdvance(page, site);
		await sameLedger(context, page, site);
		await openCase(page, site, "bank-file-books");
		await receiveBankFile(page, null);
		await page.reload();
		assert.equal(
			(
				await query(page, null, "/api/report", {
					name: "bank-files",
					day: "2026-06-04",
				})
			).rows.length,
			2,
		);
		await page.locator("#exercise").selectOption("monthly-exam");
		await page.waitForURL("**/?case=monthly-exam");
		await page.getByText("月次試験の証憑綴り（9件）", { exact: true }).click();
		assert.equal(await page.locator("#exam-evidence dt").count(), 9);
		await page
			.locator("#exam-evidence dd")
			.filter({ hasText: "INV-427" })
			.waitFor();
		await markExam(page, 15);
		await sitExam(page, null);
		await markExam(page, 100);
		const download = page.waitForEvent("download");
		await page.getByRole("button", { name: "SQLite 帳簿を保存" }).click();
		const result = await download;
		assert.equal(result.suggestedFilename(), "monthly-exam.db");
		const db = path.join(folder, "submission.db");
		await result.saveAs(db);
		assert.equal(
			fs.readFileSync(db).subarray(0, 16).toString(),
			"SQLite format 3\x00",
		);
		const grade = execFileSync(
			"python3",
			["exam/grade.py", db, "--erp", binary],
			{ cwd: root, encoding: "utf8" },
		);
		assert.match(grade, /^100\/100$/m);
		await openCase(page, site, "empty");
		assert.equal(
			(await query(page, null, "/api/documents", { day: "2027-01-01" })).count,
			4,
		);
		await exchangeLedger(page, folder);
		await annualExam(page, site, folder);
		assert.deepEqual(errors, []);
		assert.deepEqual(network, []);
		assert.deepEqual(violations, []);
		console.log(
			"Static workbench: cost distribution, concurrent tabs, conflict recovery, case isolation, bank file, version-17 native import, retained file edits, evidence and monthly and seeded annual exams completed through the forms and graded in-browser and from downloaded SQLite ledgers (100/100 each).",
		);
	} finally {
		await browser.close();
		if (server) server.close();
		fs.rmSync(folder, { recursive: true, force: true });
	}
}
module.exports = { serve, openCase, launchBrowser };
if (require.main === module)
	main().catch((e) => {
		console.error(e);
		process.exitCode = 1;
	});
