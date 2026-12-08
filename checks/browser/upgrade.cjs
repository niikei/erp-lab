// Replace the served release while two tabs still hold the former accounting engine.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { openCase, serve } = require("./public.cjs");
const { query } = require("./verify.cjs");

async function post(page, ...tokens) {
	return page.evaluate(async (tokens) => {
		try {
			const { api } = await import("./transport.js");
			return await api("/api/post", {}, { body: JSON.stringify(tokens) });
		} catch (err) {
			return { error: err.message };
		}
	}, tokens);
}
async function storedVersion(page) {
	return page.evaluate(
		() =>
			new Promise((resolve, reject) => {
				const req = indexedDB.open("erp-lab-exercises", 1);
				req.onsuccess = () => {
					const db = req.result;
					const got = db
						.transaction("ledgers")
						.objectStore("ledgers")
						.get("empty");
					got.onsuccess = () => {
						const bytes = new Uint8Array(got.result.bytes);
						db.close();
						resolve(
							new DataView(
								bytes.buffer,
								bytes.byteOffset,
								bytes.byteLength,
							).getUint32(60),
						);
					};
					got.onerror = () => reject(got.error);
				};
				req.onerror = () => reject(req.error);
			}),
	);
}
async function main() {
	const [previous, current] = process.argv.slice(2);
	if (!previous || !current)
		throw Error(
			"Pass the built previous and current reading site directories.",
		);
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "erp-upgrade-"));
	const published = path.join(temp, "site"),
		profile = path.join(temp, "profile");
	fs.symlinkSync(path.resolve(previous), published, "dir");
	const server = await serve(published);
	const site = "http://127.0.0.1:" + server.address().port + "/erp-lab/";
	const opts = process.env.ERP_LAB_BROWSER
		? { executablePath: process.env.ERP_LAB_BROWSER }
		: { channel: "chrome" };
	let context;
	const day = "2027-01-02";
	try {
		context = await chromium.launchPersistentContext(profile, opts);
		const old = await context.newPage();
		await openCase(old, site, "empty");
		assert.deepEqual(await post(old, day, "OPEN", "capital", "4000"), {
			posted: true,
		});
		const previousSchema = await storedVersion(old);
		const oldBalance = await query(old, null, "/api/report", {
			day,
			name: "balance",
		});
		fs.symlinkSync(path.resolve(current), published + "-next", "dir");
		fs.renameSync(published + "-next", published);
		const a = await context.newPage(),
			b = await context.newPage();
		await Promise.all([openCase(a, site, "empty"), openCase(b, site, "empty")]);
		const currentSchema = await storedVersion(a);
		assert.ok(currentSchema > previousSchema);
		const newBalance = await query(a, null, "/api/report", {
			day,
			name: "balance",
		});
		assert.deepEqual(
			newBalance.rows.filter((x) => oldBalance.rows.some((r) => r[1] === x[1])),
			oldBalance.rows,
		);
		assert.deepEqual(
			await Promise.all([
				post(a, day, "DP", "advance-direct", "IRON", "REF", "111"),
				post(b, day, "DP", "advance-direct", "IRON", "REF", "111"),
			]).then((x) => x.map((v) => v.posted).sort()),
			[false, true],
		);
		const stale = await post(old, day, "OLD-RETRY", "expense", "20");
		assert.match(stale.error, new RegExp("schema " + currentSchema, "i"));
		const docs = await query(a, null, "/api/documents", { day });
		assert.deepEqual(docs.rows.map((x) => x[1]).sort(), ["DP", "OPEN"]);
		await old.reload();
		assert.deepEqual(await post(old, day, "OLD-RETRY", "expense", "20"), {
			posted: true,
		});
		await context.close();
		context = await chromium.launchPersistentContext(profile, opts);
		const cold = await context.newPage();
		await openCase(cold, site, "empty");
		const books = await query(cold, null, "/api/report", {
			day,
			name: "balance",
		});
		assert.deepEqual(
			books.rows.find((x) => x[1] === "Bank"),
			["asset", "Bank", "3869"],
		);
		assert.deepEqual(
			books.rows.find((x) => x[1] === "Supplier down payments"),
			["asset", "Supplier down payments", "111"],
		);
		assert.deepEqual(await post(cold, day, "OLD-RETRY", "expense", "20"), {
			posted: false,
		});
		const receiving = cold.waitForEvent("download");
		await cold.getByRole("button", { name: "SQLite 帳簿を保存" }).click();
		const target = path.join(temp, "after.db");
		await (await receiving).saveAs(target);
		const binary = path.resolve(__dirname, "../../target/debug/erp");
		const report = execFileSync(binary, ["report", target, day, "audit"], {
			encoding: "utf8",
		});
		assert.ok(report.includes("Supplier down payments\t111\t111"));
		console.log(
			"Two concurrent opens migrated the saved ledger; a stale release could not overwrite it. A restarted browser profile and the native audit retained all three accepted documents.",
		);
	} finally {
		if (context) await context.close();
		await new Promise((resolve) => server.close(resolve));
		fs.rmSync(temp, { recursive: true, force: true });
	}
}
main().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
