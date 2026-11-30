// Run with a frozen copy of the published workbench and a fresh output directory.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { chromium } = require("playwright-core");
const { serve, openCase } = require("./public.cjs");
const { query } = require("./verify.cjs");
const root = path.resolve(__dirname, "../..");
const [outArg, monthsArg = "6", intervalArg = "0"] = process.argv.slice(2);
if (!outArg)
	throw Error(
		"Use node calendar.cjs NEW_DIRECTORY [MONTHS] [INTERVAL_SECONDS]",
	);
const out = path.resolve(outArg),
	months = Number(monthsArg),
	interval = Number(intervalArg) * 1000;
assert.ok(
	Number.isInteger(months) &&
		months >= 1 &&
		months <= 360 &&
		Number.isFinite(interval) &&
		interval >= 0,
);
fs.mkdirSync(out);
const siteDir = path.join(out, "site"),
	binary = path.join(out, "erp");
fs.cpSync(path.join(root, "target/reading"), siteDir, { recursive: true });
fs.copyFileSync(path.join(root, "target/debug/erp"), binary);
fs.chmodSync(binary, 0o700);
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
console.log(
	"Native SHA-256",
	hash(fs.readFileSync(binary)),
	"Wasm SHA-256",
	hash(fs.readFileSync(path.join(siteDir, "lab/fi_ledger_lab_bg.wasm"))),
);
const change = (p, tokens) =>
	p.evaluate(
		async (tokens) =>
			(await import("./transport.js")).api(
				"/api/post",
				{},
				{ body: JSON.stringify(tokens) },
			),
		tokens,
	);
const report = (p, day, name) => query(p, null, "/api/report", { day, name });
const seal = async (p, day) =>
	hash(
		JSON.stringify(
			await Promise.all(
				["fiscal", "trial", "balance", "income", "open", "posting-figures"].map(
					(name) => report(p, day, name),
				),
			),
		),
	);
function amount(table, id) {
	const row = table.rows.find((r) => r[0] === id);
	assert.ok(row, id);
	return Object.fromEntries(table.columns.map((key, i) => [key, row[i]]));
}
async function download(page, file) {
	const next = page.waitForEvent("download");
	await page.getByRole("button", { name: "SQLite 帳簿を保存" }).click();
	await (await next).saveAs(file);
}
async function main() {
	const server = await serve(siteDir),
		site = "http://127.0.0.1:" + server.address().port + "/erp-lab/";
	const browser = await chromium.launch(
		process.env.ERP_LAB_BROWSER
			? { executablePath: process.env.ERP_LAB_BROWSER, headless: true }
			: { channel: "chrome", headless: true },
	);
	try {
		const context = await browser.newContext({ acceptDownloads: true });
		let left = await context.newPage(),
			right = await context.newPage();
		await Promise.all([
			openCase(left, site, "empty"),
			openCase(right, site, "empty"),
		]);
		const principal = 2000000;
		await change(left, ["2028-01-01", "CAP", "capital", String(principal)]);
		let paid = 0,
			ordinary = 0,
			yearPaid = 0,
			yearOrdinary = 0;
		const checks = new Map(),
			started = performance.now();
		for (let i = 0; i < months; i++) {
			const month = new Date(Date.UTC(2028, i, 1)).toISOString().slice(0, 7),
				day = month + "-04";
			const end = new Date(Date.UTC(2028, i + 1, 0)).toISOString().slice(0, 10);
			const prefix = "M" + String(i + 1).padStart(3, "0") + "-";
			const expense = 300 + ((i * 719) % 3500),
				dupA = 100 + ((i * 521) % 900),
				dupB = 200 + ((i * 983) % 1800);
			const event = (id, kind, ...args) => [
				day,
				prefix + id,
				kind,
				...args.map(String),
			];
			const recurring = event("BILL", "expense", expense);
			const retry = await Promise.all([
				change(left, recurring),
				change(right, recurring),
			]);
			assert.deepEqual(retry.map((r) => r.posted).sort(), [false, true]);
			await Promise.all([
				change(left, event("ERR-A", "expense", dupA)),
				change(right, event("ERR-B", "expense", dupB)),
			]);
			await Promise.all([
				change(left, event("ORD", "reverse", prefix + "ERR-A")),
				change(
					right,
					event("NEG", "negative-reverse", prefix + "ERR-B", "DUPLICATE"),
				),
			]);
			await change(right, [end, prefix + "CLOSE", "close"]);
			paid += expense;
			ordinary += dupA;
			if (i % 12 === 0) {
				yearPaid = 0;
				yearOrdinary = 0;
			}
			yearPaid += expense;
			yearOrdinary += dupA;
			const trial = await report(left, end, "trial"),
				expenseFig = amount(trial, "5100"),
				bankFig = amount(trial, "1000");
			assert.equal(Number(expenseFig.debit_turnover), paid + ordinary);
			assert.equal(Number(expenseFig.credit_turnover), ordinary);
			assert.equal(Number(bankFig.debit_balance), principal - paid);
			const fiscal = amount(await report(right, end, "fiscal"), "5100");
			assert.equal(Number(fiscal.debit_turnover), yearPaid + yearOrdinary);
			assert.equal(Number(fiscal.credit_turnover), yearOrdinary);
			checks.set(end, await seal(left, end));
			if (i % 9 === 0 || i + 1 === months) {
				await left.close();
				left = await context.newPage();
				await openCase(left, site, "empty");
				assert.equal(await seal(left, end), checks.get(end));
				const db = path.join(out, "submitted.db");
				await download(left, db);
				const nativeReport = execFileSync(
					binary,
					["report", db, end, "trial"],
					{ encoding: "utf8" },
				).trimEnd();
				assert.equal(
					nativeReport,
					[trial.columns, ...trial.rows].map((r) => r.join("\t")).join("\n"),
				);
			}
			const evidence = {
				month: end,
				expense,
				ordinary_reversal: dupA,
				negative_reversal: dupB,
				bank: principal - paid,
				seal: checks.get(end),
				elapsed_seconds: (performance.now() - started) / 1000,
			};
			fs.appendFileSync(
				path.join(out, "observations.jsonl"),
				JSON.stringify(evidence) + "\n",
			);
			if (i + 1 < months && interval) await wait(interval);
		}
		for (const [day, expected] of checks)
			assert.equal(await seal(right, day), expected, day);
		console.log(
			months +
				" concurrent browser months reconciled; every closed month reopened; ending bank " +
				(principal - paid) +
				" JPY.",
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
