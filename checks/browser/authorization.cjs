const assert = require("node:assert/strict");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const server = process.env.ACADEMY_URL ? null : await serve(),
		browser = await launchBrowser();
	const url =
		process.env.ACADEMY_URL ||
		"http://127.0.0.1:" + server.address().port + "/erp-lab/play/academy.html";
	try {
		const context = await browser.newContext({
			viewport: { width: 320, height: 760 },
		});
		const page = await context.newPage();
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.goto(url);
		const gate = page.getByRole("button", { name: "Open the page" });
		if (await gate.isVisible()) await gate.click();
		const cmd = async (text) => {
			const f = page.locator("#company-code");
			await f.fill(text);
			await f.press("Enter");
			await page.locator('#company-shell[aria-busy="false"]').waitFor();
		};
		const pane = page.locator("#company-output .qas-desk");
		await cmd("REPORT journal");
		const journal = () => page.locator("#company-output").innerText();
		const plantBefore = await journal();
		await cmd("COMPANY H001");
		await cmd("REPORT journal");
		const hqBefore = await journal();
		await cmd("COMPANY L001");
		await cmd("SU53 MIKA");
		await pane
			.getByRole("heading", { name: /001.*MIKA.*FB01.*L001/ })
			.waitFor();
		await pane.getByText("BUKRS=L001　ACTVT=01", { exact: true }).waitFor();
		await pane.getByRole("button", { name: /SU56/ }).press("Enter");
		await pane.getByText("PLANT-DISPLAY　F_BKPF_BUK").waitFor();
		await pane.getByRole("link", { name: "利用者バッファ" }).press("Enter");
		await page
			.getByRole("dialog")
			.getByText("user authorization buffer", { exact: true })
			.first()
			.waitFor();
		await page.keyboard.press("Escape");
		await pane.getByRole("button", { name: /ZFI_AUTH/ }).press("Enter");
		await pane
			.getByRole("combobox", { name: "操作", exact: true })
			.selectOption("FB03");
		await pane.getByLabel("対象会社").selectOption("H001");
		await pane.getByRole("button", { name: "権限を検査" }).press("Enter");
		await pane
			.getByRole("heading", { name: /002.*MIKA.*FB03.*H001/ })
			.waitFor();
		await pane.getByText("S_TCODE　許可", { exact: true }).waitFor();
		await pane.getByText("F_BKPF_BUK　拒否").waitFor();
		await cmd("ZFI_AUTH REN FB02 H001");
		await pane.getByText("S_TCODE　拒否").waitFor();
		assert.doesNotMatch(await pane.innerText(), /F_BKPF_BUK/);
		await cmd("ZFI_AUTH MIKA FB02 H001");
		await pane.getByText("一致した権限　HQ-CHANGE").waitFor();
		await cmd("SU53 REN");
		await pane.getByRole("heading", { name: /003.*REN/ }).waitFor();
		await cmd("SU53 MIKA");
		await pane
			.getByRole("heading", { name: /002.*MIKA.*FB03.*H001/ })
			.waitFor();
		await page.reload();
		await pane.getByRole("heading", { name: /002.*MIKA/ }).waitFor();
		await cmd("COMPANY H001");
		await cmd("SU53 MIKA");
		await pane.getByRole("heading", { name: /002.*MIKA/ }).waitFor();
		await cmd("SU53 AKI");
		await pane.getByText("AKI の失敗記録は0件です。").waitFor();
		await cmd("ZFI_AUTH AKI FB03 L001");
		await pane.getByText("F_BKPF_BUK　拒否").waitFor();
		await cmd("SU56 AKI");
		await pane.getByText("F_BKPF_BUK の割当は0件です。").waitFor();
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await cmd("ZFI_AUTH MIKA INVALID H001");
		assert.match(await page.locator("#company-message").innerText(), /FB01/);
		await cmd("SU53 MIKA");
		await pane.getByRole("heading", { name: /002.*MIKA/ }).waitFor();
		await cmd("REPORT journal");
		assert.equal(await journal(), hqBefore);
		await cmd("COMPANY L001");
		await cmd("REPORT journal");
		assert.equal(await journal(), plantBefore);
		assert.deepEqual(errors, []);
		console.log(
			"QAS diagnosis passed: same-authorization field pairs, transaction-start denial, independent users, retained failure after success and reload, company switch, keyboard and 320px.",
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
