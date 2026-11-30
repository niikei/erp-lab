// Compare every dated report and trace in the browser against independent native runs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { launchBrowser, openCase, serve } = require("./public.cjs");

async function main() {
	const input = process.argv[2];
	if (!input)
		throw new Error(
			"Pass the digest file from checks/key_dates.py --manifest FILE",
		);
	const manifest = JSON.parse(fs.readFileSync(input, "utf8"));
	const server = process.env.ERP_LAB_SITE ? null : await serve();
	const site =
		process.env.ERP_LAB_SITE ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/";
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage();
		let total = 0;
		for (const [key, checks] of Object.entries(manifest)) {
			await openCase(page, site, key);
			const mismatch = await page.evaluate(async (checks) => {
				const { api } = await import("./transport.js");
				const encoder = new TextEncoder();
				const table = ({ columns, rows }) =>
					[columns, ...rows].map((row) => row.join("\t")).join("\n") + "\n";
				for (const [day, kind, name, expected] of checks) {
					let output;
					if (kind === "trace") {
						const d = await api("/api/trace", { day, id: name });
						output =
							table(d.header) +
							table(d.entries) +
							"[source documents]\n" +
							table(d.sources) +
							"[subsequent documents]\n" +
							table(d.subsequent);
						if (d.centers.rows.length)
							output += "[cost centers]\n" + table(d.centers);
					} else {
						output = table(
							await api("/api/report", {
								day,
								name,
								ledger: kind === "management" ? "MG" : "0L",
							}),
						);
					}
					const buf = await crypto.subtle.digest(
						"SHA-256",
						encoder.encode(output.replace(/\n+$/, "")),
					);
					const actual = Array.from(new Uint8Array(buf), (v) =>
						v.toString(16).padStart(2, "0"),
					).join("");
					if (actual !== expected)
						return { day, kind, name, expected, actual, output };
				}
				return null;
			}, checks);
			assert.equal(mismatch, null, key + " " + JSON.stringify(mismatch));
			total += checks.length;
			console.log(
				key + ": " + checks.length + " comparable native and browser results",
			);
		}
		console.log(
			browser.browserType().name() +
				" " +
				browser.version() +
				": " +
				total +
				" matching reports and traces across " +
				Object.keys(manifest).length +
				" case ledgers.",
		);
	} finally {
		await browser.close();
		if (server) server.close();
	}
}
main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
