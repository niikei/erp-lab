// Drive the offline course through its public controls. The exhaustive pass uses
// answers as fixtures for navigation; the desk and exams verify independent data.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launchBrowser, serve } = require("./public.cjs");
async function main() {
	const root = path.resolve(__dirname, "../.."),
		tmp = fs.mkdtempSync(path.join(os.tmpdir(), "erp-academy-"));
	let server, browser;
	try {
		const explicit = process.env.ACADEMY_URL;
		if (!explicit) server = await serve();
		const url =
			explicit ||
			"http://127.0.0.1:" +
				server.address().port +
				"/erp-lab/play/academy.html";
		browser = await launchBrowser();
		const p = await browser.newPage({
			viewport: { width: 390, height: 844 },
			acceptDownloads: true,
		});
		const errors = [];
		p.on("pageerror", (e) => errors.push(e.message));
		await p.goto(url + "?mode=course");
		const gate = p.getByRole("button", { name: "Open the page" });
		if (await gate.isVisible()) {
			for (
				let i = 0;
				i < 20 && !(await gate.evaluate((el) => el === document.activeElement));
				i++
			)
				await p.keyboard.press("Tab");
			await p.keyboard.press("Enter");
		}
		await p.locator("[data-track=fb01]").waitFor();
		p.setDefaultTimeout(5000);
		const cat = await p
			.locator("#catalog")
			.evaluate((e) => JSON.parse(e.textContent));
		const seed = await p.evaluate(
				() => JSON.parse(localStorage.getItem("erp-lab-academy-2")).seed,
			),
			amount = 600 + (seed % 2900);
		const read = (id) => p.locator("#" + id).innerText();
		async function enter(s) {
			await p.locator("#cmd").fill(String(s));
			await p.keyboard.press("Enter");
			await p.locator('#station[aria-busy="false"]').waitFor();
		}
		async function next() {
			await p.locator("#buttons button").first().waitFor();
			assert.equal(
				await p.locator("#line").isVisible(),
				false,
				await read("feedback"),
			);
			await p.keyboard.press("Enter");
		}
		async function pass(s) {
			await enter(s);
			await p.waitForFunction(
				() =>
					document.querySelector("#line").hidden ||
					document.querySelector("#feedback").textContent,
			);
			assert.ok(
				await p.locator("#line").isHidden(),
				s + " → " + (await read("feedback")),
			);
			await next();
		}
		async function home() {
			await p.keyboard.press("Escape");
		}
		async function open(id) {
			const b = p.locator('[data-track="' + id + '"]');
			await b.waitFor({ state: "attached" });
			if (!(await b.isVisible())) {
				const summary = b.locator("..").locator("summary");
				await summary.focus();
				await p.keyboard.press("Enter");
			}
			await b.focus();
			await p.keyboard.press("Enter");
			await p.locator('#station[aria-busy="false"]').waitFor();
		}
		await open("fb01");
		await pass("FB01");
		await pass("L001 SA 2026-07-31 2026-07-31 JPY BK-731");
		await enter("40 4000 " + amount);
		await enter("50 1000 " + (amount + 1));
		await enter("SIMULATE");
		assert.match(await read("feedback"), /差額 1 円（貸方が多い）/);
		await enter("SELECT COUNT(*) FROM BKPF");
		assert.match(await read("screen"), /2/);
		await p.reload();
		await p.locator("[data-track=fb01]").waitFor();
		await open("fb01");
		await enter("DRAFT");
		assert.match(await read("screen"), /4000 売上高/);
		await enter("EDIT 3 50 1000 " + amount);
		assert.match(await read("feedback"), /行番号/);
		await enter("EDIT 2 50 1000 " + amount);
		await enter("SIMULATE");
		assert.match(await read("feedback"), /差額は0円.*4000 売上高/);
		await enter("EDIT 1 40 5100 " + amount);
		await enter("40 5100 1000000001");
		assert.match(await read("feedback"), /10億/);
		await enter("40 5100 1");
		await enter("50 5100 1");
		await enter("SIMULATE");
		assert.match(await read("feedback"), /差額は0円/);
		await enter("DELETE 3");
		await enter("UNDO");
		await pass("SIMULATE");
		// v2.2 could save a simulated draft with the right net but extra offsetting lines.
		await p.evaluate(() => {
			const key = "erp-lab-academy-2",
				saved = JSON.parse(localStorage.getItem(key));
			saved.records.fb01.draft.lines.push(["40", "5100", 1], ["50", "5100", 1]);
			localStorage.setItem(key, JSON.stringify(saved));
		});
		await p.reload();
		await p.locator("[data-track=fb01]").waitFor();
		await open("fb01");
		await enter("POST");
		assert.match(await read("feedback"), /差額は0円/);
		await enter("SELECT count(*) FROM BKPF");
		assert.match(await read("screen"), /2/);
		await enter("BACK");
		await enter("DELETE 4");
		await enter("DELETE 3");
		assert.match(await read("work-title"), /明細の入力/);
		await enter("EDIT 1 40 5100 " + (amount - 1));
		await enter("40 5100 1");
		await pass("SIMULATE");
		await pass("POST");
		await pass("FB03 L001 2026 0000000003");
		await home();
		await open("se16h");
		await pass("SE16H");
		await pass("ACDOCA");
		await enter("RBUKRS=L001 RLDNR=0L GJAHR=2026 BELNR=0000000003");
		assert.equal(await p.locator("#screen tbody tr").count(), 3);
		await next();
		await pass("GROUP RACCT SUM HSL");
		await enter("select '0000000003'");
		assert.match(await read("feedback"), /検算|定数|明細/);
		await enter("WITH x AS (SELECT 1) DELETE FROM documents");
		assert.ok(await read("feedback"));
		await pass("SELECT BELNR FROM BKPF WHERE XBLNR='BK-731'");
		await pass(
			"SELECT a.RACCT,a.HSL FROM ACDOCA a JOIN BKPF b ON a.RBUKRS=b.BUKRS AND a.GJAHR=b.GJAHR AND a.BELNR=b.BELNR WHERE b.XBLNR='BK-731' ORDER BY a.RACCT,a.DOCLN",
		);
		await pass(
			"SELECT RACCT,sum(HSL) FROM ACDOCA WHERE RLDNR='0L' GROUP BY RACCT ORDER BY 1",
		);
		await home();
		await open("abap");
		await pass(
			"SELECT FROM acdoca FIELDS racct, hsl WHERE belnr = @lv_belnr ORDER BY racct, docln INTO TABLE @DATA(lt_rows).",
		);
		await home();
		await open("program");
		await enter("0");
		await p.waitForFunction(() =>
			document.querySelector("#feedback").textContent.includes("検算"),
		);
		await pass(
			'typeof fetch==="undefined" && typeof indexedDB==="undefined" && typeof postMessage==="undefined" ? rows.reduce((a,b)=>a+b,0) : NaN',
		);
		await pass('rows.filter(x=>x.acct==="1000").reduce((a,b)=>a+b.amt,0)');
		await home();
		await open("triage");
		for (const c of ["SM37", "ST22", "SM13", "SM21", "SM12"]) await pass(c);
		await enter("LOG SM13");
		assert.match(await read("screen"), /U447|U331/);
		await pass(seed % 2 ? "UPDATE U447 DOC-91" : "OUTPUT U331 DOC-75");
		await pass("3 12");
		const jobResults = p.locator("#screen .job-monitor");
		const canceled = jobResults
			.locator("details")
			.filter({ has: p.locator("summary", { hasText: "Canceled" }) });
		await canceled.locator("summary").focus();
		await p.keyboard.press("Enter");
		const number = (await canceled.locator("summary").innerText()).match(
			/FI_CLOSE\s+(\d{8})/,
		)[1];
		const stop = await canceled
			.locator("li")
			.filter({ hasText: /A\s+Step/ })
			.innerText();
		const stepNumber = stop.match(/Step (\d{2})/)[1];
		const program = (
			await canceled
				.locator("li")
				.filter({ hasText: new RegExp("^" + stepNumber + "\\s+ZFI_") })
				.innerText()
		).match(/ZFI_\w+/)[0];
		const reference = stop.match(/DOC-\d+/)[0];
		await enter(["00221001", stepNumber, program, reference].join(" "));
		assert.ok(await p.locator("#line").isVisible());
		assert.match(await read("feedback"), /確認/);
		await pass([number, stepNumber, program, reference].join(" "));
		await home();
		await open("basis");
		const req = "UP" + (200 + (seed % 600)),
			app = "APP" + (1 + (seed % 2));
		for (const cmd of [
			"SM37 PAY" + (110 + (seed % 800)),
			"ST22 " + app,
			"SM13 " + req,
			"SM21 " + app,
			"SM12 FI_BATCH",
			"BANK RIM-10",
			"REBOOK",
			"POST 2026-04-10 RUN pay-run PLAN",
			"POST 2026-04-10 RUN pay-run PLAN",
			"POST 2026-04-11 ST bank-line RIM-10 OUT 118200",
			"POST 2026-04-11 MATCH reconcile ST RUN.1 RUN.2",
			"REPORT 2026-04-10 payment-history",
			"0 " + req + " 118200",
			"SU53 MIKA",
			"L001 01",
		])
			await pass(cmd);
		await home();
		await open("transactions");
		for (const cmd of [
			"ME21N RIM WHEEL 3",
			"ME23N P3",
			"MIGO P3 2",
			"MIRO R2 6300",
			"FBL1N RIM",
			"F-53 I2",
			"FBL3N 1000",
			"F-28 AO 2000 A2",
			"FBL5N AO",
			"F-32 A1 IN",
			"FBRA WR",
			"F-32 A2 IN",
			"FB08 DUP",
			"A1",
		])
			await pass(cmd);
		await home();
		await open("restore");
		await pass("BACKUP FI0730");
		await pass("POST 2026-07-31 F71 expense 650");
		await pass("RESTORE FI0730");
		await p.reload();
		await p.locator("[data-track=restore]").waitFor({ state: "attached" });
		await open("restore");
		await pass("SELECT COUNT(*) FROM documents WHERE id='F71'");
		await pass("POST 2026-07-31 F71 expense 650");
		await pass("9350");
		await home();
		const dd = "DEVK9" + (10000 + (seed % 80000)),
			rp = "DEVK9" + (10001 + (seed % 80000));
		await open("transport-organizer");
		for (const action of [
			"SE10 DEVK910000",
			"RELEASE TASK DEVK910002",
			"RELEASE REQUEST DEVK910000",
			"IMPORT QAS DEVK910000",
			"ZFI_SOURCE_LIST 0004",
			"2 100000",
		])
			await pass(action);
		await home();
		await open("stms");
		await pass("STMS QAS");
		await enter("IMPORT QAS " + rp);
		assert.match(await read("feedback"), /0008/);
		await pass("IMPORT QAS " + dd);
		await pass("IMPORT QAS " + rp);
		await pass("LOG " + rp);
		await pass("SELECT count(*),sum(HSL) FROM ACDOCA WHERE LAB_ID='JV-731'");
		await pass("QAS " + rp + " 0004");
		await home();
		await open("pool");
		const sweep = 80000 + (seed % 9) * 1000;
		await pass("F3266A");
		await pass("F3265 PLANT HQ " + sweep);
		await enter("RESEND");
		assert.ok(await read("feedback"));
		await pass("TRACE");
		await pass("PLANT pool-lend HQ SW-31 " + sweep);
		await p.reload();
		await p.locator("[data-track=pool]").waitFor({ state: "attached" });
		await open("pool");
		await pass("HQ pool-borrow PLANT SW-31 " + sweep);
		await pass("PLANT bank-line SW-31 OUT " + sweep);
		await pass("HQ bank-line SW-31 IN " + sweep);
		await pass("PLANT reconcile ST31 SWEEP");
		await pass("HQ reconcile ST31 SWEEP");
		await enter("PLANT REPORT");
		assert.match(await read("screen"), /20000/);
		await enter("HQ REPORT");
		assert.ok((await read("screen")).includes(String(30000 + sweep)));
		await pass([20000, 30000 + sweep, sweep, 50000 + sweep].join(" "));
		await pass("0");
		await pass("10");
		await pass("8000 0");
		const proposal = p.locator("#screen .cash-proposal");
		await proposal.getByLabel("子口座の目標残高").fill("66000");
		await proposal.getByLabel("一回の下限").fill("10000");
		await proposal.getByLabel("一回の上限").fill("35000");
		await proposal.getByRole("button", { name: /振替案を計算/ }).press("Enter");
		await proposal.locator('[data-signed="-35000"]').waitFor();
		assert.match(await proposal.innerText(), /11,000円 不足/);
		await pass("H001 L001 35000 11000");
		const register = p.locator("#screen .pool-register");
		assert.match(await register.innerText(), /OCT-26.*期間終了/);
		await register.getByLabel("契約参照").fill("NOV-26");
		await register.getByLabel("有効終了日").fill("2026-11-30");
		await register.getByLabel("契約の振替方向").selectOption("down");
		await register.getByLabel("子口座の目標残高").fill("66000");
		await register.getByLabel("一回の下限").fill("10000");
		await register.getByLabel("一回の上限").fill("35000");
		await register.getByRole("button", { name: "契約を登録" }).press("Enter");
		await p.locator("#line").waitFor({ state: "hidden" });
		await next();
		const requestPane = p.locator("#screen");
		await requestPane.getByLabel("支払会社").selectOption("H001");
		await requestPane.getByLabel("振替額（JPY）").fill("35000");
		await requestPane.getByLabel("指図参照").fill("TOP-1101");
		await requestPane
			.getByRole("button", { name: "支払依頼を登録" })
			.press("Enter");
		await p.locator("#line").waitFor({ state: "hidden" });
		assert.match(await read("screen"), /PR-000001/);
		await next();
		await pass("PR-000001 0");
		await pass("RELEASE PR-000001 H001 2026-11-01");
		await pass("RELEASED L001-JPY TOP-1101");
		for (const [label, code, value] of [
			["工場", "1160", sweep],
			["親会社", "2160", -sweep],
		]) {
			const down = p.waitForEvent("download");
			await p.getByRole("button", { name: label + "の SQLite を保存" }).focus();
			await p.keyboard.press("Enter");
			const file = path.join(tmp, code + ".db");
			await (await down).saveAs(file);
			execFileSync("python3", [
				"-c",
				"import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); assert db.execute('select sum(amount) from lines where account=?',(sys.argv[2],)).fetchone()[0]==int(sys.argv[3]); assert db.execute('select count(*) from bank_matches').fetchone()[0]==2; assert db.execute('select code from company').fetchone()[0]==('L001' if sys.argv[2]=='1160' else 'H001')",
				file,
				code,
				String(value),
			]);
		}
		await home();
		await open("application-jobs");
		await pass("AJ-0742");
		await pass("AJ-0744 99400");
		await home();
		await open("job-scheduling");
		for (const cmd of [
			"SM36 FI_MORNING ZFI_CLOSED ZFI_TRIAL",
			"RELEASE 80000001 2026-08-01T06:00",
			"TICK 2026-08-01T05:59",
			"TICK 2026-08-01T06:00",
			"SM36 FI_MORNING ZFI_TRIAL",
			"IMMEDIATE 80000002",
			"SP01 8000000201",
			"HANDOVER 80000002 99400",
		])
			await pass(cmd);
		await home();
		await open("spool-delivery");
		for (const cmd of [
			"INSPECT 8000000101 99400 0",
			"SEND WH01 2 SHIP01",
			"SIGNAL SHIP01 WAITING",
			"UNKNOWN",
			"RECEIVE SHIP01 WH-17 1",
			"SEND FI01 1 FILE01",
			"SIGNAL FILE01 WAITING",
			"SIGNAL FILE01 PRINTING",
			"HANDOVER 2 3 1 99400",
		])
			await pass(cmd);
		await home();
		await open("process-monitor");
		await pass("2");
		await pass("qas-b_QAS_01 1 BATCH_FI");
		await pass("Waiting SM37");
		await home();
		await open("cash-position");
		for (const cmd of [
			"40000 5000",
			"MATCH PAY BS-2026-11-01-104.1",
			"PROFILE SHIFT EOD 親会社の資金当番",
			"40000 5000",
			"UNMATCH CM-03",
			"MATCH PAY BS-2026-11-01-104.1",
			"BOOK PAY BS-2026-11-01-104.1",
			"40000 40000",
		])
			await pass(cmd);
		await home();
		await open("bank-balances");
		for (const cmd of ["20000 100000", "SW-31 RX-01", "0 CLAV", "35000 COPY"])
			await pass(cmd);
		await home();
		await open("cash-forecast");
		for (const cmd of [
			"110000 102000",
			"BANK 10000",
			"10000 24000",
			"2026-08-05 78000",
			"58000 32000",
			"AR-B 10000",
		])
			await pass(cmd);
		await home();
		await open("treasury-payment");
		await pass("F111 PR-000001 2026-11-01 NOV01");
		await pass("0 0");
		await pass("HQ IMPORT transfer-H001.xml");
		await enter("DEBIT PAY-1 HDB-02");
		assert.match(await read("feedback"), /取引参照/);
		await pass("DEBIT PAY-1 HDB-01");
		await pass("MATCH HDB-01 BANK-1");
		await pass("PLANT IMPORT transfer-L001.xml");
		await pass("HDB-01 LCR-01");
		await home();
		await open("transfer-evidence");
		await pass("HQ IMPORT transfer-H001.xml");
		await pass("HDB-01 PENDING");
		await pass("PLANT IMPORT transfer-L001.xml");
		const evidence = p.locator("#screen .transfer-evidence");
		await evidence.getByText("LCR-01").waitFor();
		assert.doesNotMatch(await evidence.innerText(), /LCR-02/);
		await pass("HDB-01 LCR-01");
		await home();
		await open("grir-desk");
		const grir = p.locator("#screen");
		await p.locator("#notebook > summary").press("Enter");
		await p
			.locator("#notes")
			.getByRole("link", { name: "整備伝票" })
			.press("Enter");
		await p
			.getByRole("dialog")
			.getByText("account maintenance document", { exact: true })
			.first()
			.waitFor();
		await p.keyboard.press("Escape");
		await p.locator("#field-library button").first().press("Enter");
		await p
			.locator("#field-library pre")
			.filter({ hasText: "MAINT-104" })
			.waitFor();
		await p.locator("#notebook > summary").press("Enter");
		await pass("PO-104 4 12800");
		await grir.getByLabel("仕入先の回答参照").fill("RIM-0831");
		await grir
			.getByRole("button", { name: "追加請求なしの回答を記録" })
			.press("Enter");
		await p.locator("#line").waitFor({ state: "hidden" });
		await next();
		await grir.getByRole("button", { name: "仕訳を試算" }).press("Enter");
		await grir.getByText(/借方.*2100.*12,800/).waitFor();
		await grir.getByText(/貸方.*5200.*12,800/).waitFor();
		await grir.getByRole("button", { name: "GR/IR 差額を転記" }).press("Enter");
		await p.locator("#line").waitFor({ state: "hidden" });
		await next();
		await grir.getByText("整備仕訳　MAINT-104").press("Enter");
		await pass("2100 5200 12800");
		await pass("12800");
		await grir.getByLabel("取消根拠の参照").fill("LATE-INVOICE");
		await grir.getByRole("button", { name: "仕訳を試算" }).press("Enter");
		await grir.getByText(/借方.*5200.*12,800/).waitFor();
		await grir.getByRole("button", { name: "整備を取り消す" }).press("Enter");
		await p.locator("#line").waitFor({ state: "hidden" });
		await next();
		await pass("bill-part GR-A 1 3200");
		await enter("MR11 PO-104 2026-08-31");
		await grir.getByRole("heading", { name: /追加請求待ち.*0/ }).waitFor();
		await pass("0 9600 12800");
		await home();
		await open("authorization-desk");
		const qas = p.locator("#screen .qas-desk");
		await qas.getByRole("heading", { name: /001.*MIKA.*FB01.*L001/ }).waitFor();
		await pass("F_BKPF_BUK L001 01");
		await qas
			.getByRole("combobox", { name: "操作", exact: true })
			.selectOption("FB03");
		await qas.getByLabel("対象会社").selectOption("L001");
		await qas.getByRole("button", { name: "権限を検査" }).press("Enter");
		await p.locator("#line").waitFor({ state: "hidden" });
		await next();
		await pass("ZFI_AUTH MIKA FB03 H001");
		await pass("F_BKPF_BUK H001 03");
		await qas.getByText("HQ-CHANGE　F_BKPF_BUK").waitFor();
		await pass("PLANT-DISPLAY HQ-CHANGE");
		await pass("ZFI_AUTH REN FB02 H001");
		await pass("S_TCODE FB02");
		await pass("ZFI_AUTH MIKA FB02 H001");
		await enter("SU53 REN");
		await qas.getByRole("heading", { name: /004.*REN/ }).waitFor();
		await enter("SU53 MIKA");
		await qas.getByRole("heading", { name: /003.*MIKA/ }).waitFor();
		await pass("003 FB03 H001 03");
		await home();
		await open("pool-interest-desk");
		const interest = p.locator("#interest-lesson");
		await interest.getByRole("button", { name: "利息を試算" }).press("Enter");
		await interest.getByRole("heading", { name: /受取利息.*362円/ }).waitFor();
		assert.match(await interest.innerText(), /730/);
		assert.equal(
			await interest.getByRole("button", { name: "未収利息を計上" }).count(),
			0,
		);
		await pass("362");
		for (const label of ["未収利息を計上", "未払利息を計上"]) {
			await interest.getByRole("button", { name: "利息を試算" }).press("Enter");
			await interest.getByLabel("利息通知の参照").fill("INT-0831");
			await interest.getByRole("button", { name: label }).press("Enter");
			await p.locator("#line").waitFor({ state: "hidden" });
			await next();
		}
		await pass("HQ bank-line IX-902 OUT 362");
		async function settleInterest() {
			await interest.getByLabel("銀行参照").fill("IX-902");
			await interest
				.getByRole("button", { name: "利息の入出金を転記" })
				.press("Enter");
			await p.locator("#line").waitFor({ state: "hidden" });
			await next();
		}
		await settleInterest();
		await pass("HQ reconcile DEBIT-01 INT-OUT");
		await enter("ZPOOL_INT HQ 2026-09-01");
		assert.match(await interest.innerText(), /HI-831/);
		await pass("362 0");
		await pass("PLANT bank-line IX-902 IN 362");
		await settleInterest();
		await pass("PLANT reconcile CREDIT-02 INT-IN");
		await pass("60000 0 0");
		await home();
		await open("pool-return");
		await p.getByRole("button", { name: "親会社の銀行照合表" }).press("Enter");
		assert.match(
			await read("screen"),
			/差額（銀行−帳簿）\s*-35,000円\s+未照合\s+1 行/,
		);
		assert.match(await read("screen"), /DEBIT-48/);
		assert.doesNotMatch(await read("screen"), /CREDIT-91/);
		await enter("BANK PLANT");
		assert.match(
			await read("screen"),
			/差額（銀行−帳簿）\s*35,000円\s+未照合\s+1 行/,
		);
		await enter("BANK HQ 2026-10-31");
		assert.match(
			await read("screen"),
			/差額（銀行−帳簿）\s*0円\s+未照合\s+0 行/,
		);
		assert.doesNotMatch(await read("screen"), /DEBIT-48/);
		await pass("LOANS HQ 2026-10-31");
		await enter("HQ pool-repay H76 RET-01 35000");
		assert.match(await read("screen"), /試算のみ/);
		await enter("LOANS HQ 2026-11-01");
		assert.ok(!(await read("screen")).includes("5000"));
		await pass("HQ pool-repay H77 RET-01 35000");
		await p.reload();
		await p.locator("[data-track=pool-return]").waitFor({ state: "attached" });
		await open("pool-return");
		await enter("LOANS PLANT 2026-10-31");
		assert.match(await read("screen"), /L22/);
		await pass("PLANT pool-collect L22 RET-01 35000");
		await p
			.locator("#ticket")
			.getByRole("link", { name: "銀行照合表", exact: true })
			.press("Enter");
		assert.match(await read("term-content"), /bank reconciliation/);
		await p.locator("#term-dialog").press("Escape");
		for (const [company, ref] of [
			["HQ", "DEBIT-48"],
			["PLANT", "CREDIT-91"],
		]) {
			await enter("BANK " + company);
			assert.ok(
				await p.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
			assert.match(
				await read("screen"),
				/差額（銀行−帳簿）\s*0円\s+未照合\s+2 行/,
			);
			const openRows = await p
				.locator("#screen tbody tr")
				.evaluateAll((rows) =>
					rows
						.map((row) => Array.from(row.cells, (cell) => cell.textContent))
						.filter((row) => row[5] === "未照合"),
				);
			const statement = openRows.find(
				(row) => row[1] === "銀行明細" && row[3] === ref,
			);
			const posting = openRows.find(
				(row) => row[1] === "帳簿" && row[3] === "RET-01",
			);
			assert.ok(statement && posting);
			await pass([company, "reconcile", statement[2], posting[2]].join(" "));
			await enter("BANK " + company);
			assert.match(await read("screen"), /未照合\s+0 行/);
			assert.equal(
				await p
					.locator("#screen tbody tr td:last-child")
					.filter({ hasText: /^MRET$/ })
					.count(),
				2,
			);
		}
		await enter("HQ REPORT");
		assert.match(await read("screen"), /75000/);
		await pass("40000 5000 45000");
		await home();
		await open("gl-items-desk");
		await enter("F2217 2100 OPEN 2026-07-31 0L PO-A");
		await pass("5 16000 16000 0");
		async function clearGl() {
			await enter("F.13 PO-A");
			await p
				.locator("#gl-investigation")
				.getByRole("button", { name: "テスト実行" })
				.press("Enter");
			await p
				.locator("#gl-investigation")
				.getByRole("button", { name: "この明細を消し込む" })
				.press("Enter");
			await p.locator("#line").waitFor({ state: "hidden" });
			await next();
		}
		await clearGl();
		await enter("FBL3N 2100 CLEARED 2026-08-01 0L PO-A");
		await pass("CLR-A 2026-08-01 5");
		await pass("FBRA CLR-A CHECK-DELIVERY");
		await enter("F2217 2100 OPEN 2026-08-03 0L PO-A");
		await pass("5 0 RESET-A");
		await clearGl();
		await home();
		await open("statement-desk");
		await enter("-20000 L.OD 20000");
		assert.match(await read("feedback"), /先に指定の報告日/);
		await enter("F.01 2026-12-31 L.OD");
		await pass("-20000 L.OD 20000");
		await enter("F0708 2027-01-04 2026-12-31");
		await pass("30000 -20000 50000");
		await enter("F0708 2027-01-04 2026-12-31 SYS.BF");
		const sheet = p.locator("#statement-investigation");
		await sheet
			.getByRole("button", { name: /5100.*Operating expenses/ })
			.press("Enter");
		await sheet.locator("summary").filter({ hasText: /RENT$/ }).press("Enter");
		await sheet
			.getByRole("cell", { name: "RENT", exact: true })
			.first()
			.waitFor();
		await pass("-120000 RENT 50000");
		await enter("W0161 2027-01-04 2027-01-03 A.CASH");
		await sheet.getByRole("button", { name: /1000.*Bank/ }).press("Enter");
		await sheet.locator("summary").filter({ hasText: /IN$/ }).press("Enter");
		await sheet
			.getByRole("cell", { name: "BUYER", exact: true })
			.first()
			.waitFor();
		await pass("IN -50000 -20000 0");
		await enter("W0161 2027-01-04 2027-01-04 MG 0L SYS.PL");
		await sheet.getByRole("button", { name: /P.OPER.*7,500/ }).press("Enter");
		await sheet.locator('[data-source="P.OPER/報告/5120"]').press("Enter");
		await sheet.locator("summary").filter({ hasText: /EST$/ }).press("Enter");
		await sheet
			.getByRole("cell", { name: "BUYER", exact: true })
			.first()
			.waitFor();
		await pass("EST 42500 50000 -7500");
		await home();
		await open("purchase-desk");
		await enter("6 4 19200");
		assert.match(await read("feedback"), /先に指定された発注/);
		await enter("ME23N PO-7 2026-07-05");
		await pass("6 4 19200");
		await enter("ME23N PO-7 2026-07-31");
		await pass("2 4 19200");
		await enter("/nME23N PO-7 2026-08-02");
		const bills = p.locator("#purchase-investigation");
		await bills.getByText(/伝票を照会.*AP-81$/).press("Enter");
		await bills.getByRole("cell", { name: "DOCK-1", exact: true }).waitFor();
		await pass("AP-81 6400 6750 350");
		await enter("ME23N PO-7 2026-08-03");
		await pass("DOCK-2 1 3200");
		await home();
		await open("balance-desk");
		await enter("50000 4800 45200");
		assert.match(await read("feedback"), /先に指定された勘定/);
		await enter("FAGLB03 1000 2026-12-31");
		await pass("50000 4800 45200");
		await enter("F0707A 1000 2027-01-01");
		await p
			.locator("#balance-investigation")
			.getByText("この期間の転記は0件です。")
			.waitFor();
		await pass("45200 0");
		await enter("FAGLB03 5100 2027-01-02");
		const negative = p
			.locator("#balance-investigation details details")
			.filter({ has: p.locator("summary", { hasText: /NEG$/ }) });
		await negative.locator("summary").press("Enter");
		await negative.getByRole("cell", { name: "DUP-B", exact: true }).waitFor();
		await pass("NEG DUP-B -4800");
		await enter("F0707A 1000 2027-01-02 0L");
		await pass("2400 -2400 50000");
		await home();
		await open("payment-review");
		await enter("HOLD MISSING-RECEIPT");
		assert.match(await read("feedback"), /先に指定の支払案/);
		await enter("F6782 PLAN 2026-04-10");
		const plan = p.locator("#payment-investigation");
		await plan.getByLabel("選定理由").selectOption("blocked");
		assert.equal(await plan.locator("[data-invoice]").count(), 1);
		await plan.getByText("支払制御　HOLD", { exact: true }).press("Enter");
		await plan.getByText(/2026-04-04.*block.*Missing-receipt/).waitFor();
		await pass("HOLD Missing-receipt");
		await enter("F0770 PLAN 2026-04-10");
		assert.doesNotMatch(await plan.innerText(), /RIM-10|CLEAR-ST/);
		await pass("CN 1800 88200");
		await enter("F0770 PLAN 2026-04-10");
		await pass("RUN.3 D-NEXT");
		await enter("F0770 PLAN 2026-04-11");
		await plan
			.getByText("銀行照合　CLEAR-ST", { exact: true })
			.first()
			.press("Enter");
		await plan
			.getByRole("cell", { name: "RUN.2", exact: true })
			.first()
			.waitFor();
		await pass("RIM-10 2 -118200");
		await home();
		await open("partner-items");
		await enter("AR-A AR-B");
		assert.match(await read("feedback"), /先に当該取引先/);
		const worklist = p.locator("#partner-investigation");
		await worklist.getByLabel("得意先").fill("AO");
		await worklist.getByLabel("基準日").fill("2026-07-31");
		await worklist.getByRole("button", { name: "照会" }).press("Enter");
		await worklist.locator('[data-doc="BANK"]').waitFor();
		assert.doesNotMatch(await worklist.innerText(), /CLR-801|AP-A/);
		await pass("AR-A AR-B");
		await enter("F0711 AO CLEARED 2026-08-01");
		const wrong = worklist
			.locator('[data-doc="BANK"] details')
			.filter({ has: p.locator("summary", { hasText: "消込　CLR-801" }) });
		await wrong.locator("summary").press("Enter");
		await wrong.getByRole("cell", { name: "AR-A", exact: true }).waitFor();
		assert.doesNotMatch(await wrong.innerText(), /RST-803|CLR-804/);
		await wrong.getByText("仕訳行　0 件", { exact: true }).waitFor();
		await pass("AR-A CLR-801");
		await enter("FBL5N AO OPEN 2026-08-03");
		await pass("CLR-801 RST-803");
		await enter("FBL5N AO ALL 2026-08-04");
		await pass("CLR-804 AR-A");
		await enter("F0712 AO OPEN 2026-08-04");
		assert.doesNotMatch(await worklist.innerText(), /AR-A|BANK/);
		await pass("V-71 4000");
		await home();
		await open("bank-items");
		const bankPane = p.locator("#screen .bank-work");
		const oldSource = bankPane.locator('details[data-doc="L22"]');
		await oldSource.locator("summary").press("Enter");
		await oldSource.getByRole("table").waitFor();
		assert.match(
			await oldSource.innerText(),
			/会計年度\s*2026[\s\S]*0000000003/,
		);
		await bankPane
			.getByRole("button", { name: "この照合を取り消す" })
			.press("Enter");
		await next();
		const confirmMatch = bankPane.getByRole("button", {
			name: "選択した仕訳と照合する",
		});
		await bankPane.getByRole("checkbox", { name: /L22/ }).press("Space");
		await confirmMatch.press("Enter");
		await p
			.locator("#feedback")
			.filter({ hasText: /元伝票の参照/ })
			.waitFor();
		await bankPane.getByRole("checkbox", { name: /L22/ }).press("Space");
		await bankPane.getByRole("checkbox", { name: /L35/ }).press("Space");
		await confirmMatch.press("Enter");
		await next();
		await p.reload();
		await open("bank-items");
		await bankPane.getByRole("checkbox", { name: /RECEIPT/ }).press("Space");
		assert.equal(await confirmMatch.isEnabled(), false);
		await bankPane.getByRole("checkbox", { name: /FEE/ }).press("Space");
		await confirmMatch.press("Enter");
		await next();
		await enter("BANK 2026-10-31");
		assert.match(await read("screen"), /OLD/);
		await enter("BANK 2026-11-01");
		assert.match(await read("screen"), /NETMATCH/);
		await pass("OLD FIX 49700");
		const feeSource = bankPane.locator('details[data-doc="FEE"]');
		await feeSource.locator("summary").press("Enter");
		await feeSource.getByRole("table").waitFor();
		assert.match(await feeSource.innerText(), /REM-61/);
		await enter("L001 2026 NETMATCH 5100 1000");
		assert.match(await read("feedback"), /元伝票番号/);
		await pass("L001 2026 0000000009 5100 1000");
		await home();
		await open("bank");
		for (const c of [
			"PREVIEW bank-opening.xml",
			"IMPORT bank-opening.xml",
			"PREVIEW bank-day.xml",
			"IMPORT bank-day.xml",
			"129700",
		])
			await pass(c);
		await enter("F1564 2026-06-03");
		assert.match(await read("screen"), /LAB-STATEMENT-62/);
		assert.doesNotMatch(await read("screen"), /LAB-STATEMENT-63/);
		await enter("F1564 2026-06-04");
		assert.match(await read("screen"), /LAB-STATEMENT-63/);
		await pass("62 63");
		await enter("F6388 2026-06-04 2026-06-01");
		await p.locator("#screen .bank-monitor").waitFor();
		assert.match(await read("screen"), /未照合明細\s+1 ／ 1 件/);
		await pass("0 1");
		await enter("F6388 2026-06-04 2026-06-01");
		const movements = p.locator("#screen .monitor-postings");
		await movements.locator("summary").first().press("Enter");
		await movements.locator('details[data-doc="FEE"] summary').press("Enter");
		await movements.getByRole("cell", { name: /5100/ }).waitFor();
		await pass("RECEIPT FEE 29700");
		await home();
		// All entries and all sections, including remediation after an incorrect answer.
		for (const [key, unit] of Object.entries(cat.seminars)) {
			await open("study-" + key);
			if (key === "foundations") {
				await enter("incorrect");
				assert.ok(await read("feedback"));
			}
			for (const card of unit.cards) await pass(card.answer);
			if (key === "foundations") {
				assert.match(await read("position"), /再確認/);
				await pass(unit.cards[0].answer);
			}
			await home();
		}
		for (const catName of ["terms", "cases", "apps", "dialogues"]) {
			const entries = cat.dictionary[catName];
			for (let i = 0; i < entries.length; i += 10) {
				await open(catName + "-" + i);
				for (const e of entries.slice(i, i + 10)) {
					const answer =
						catName === "terms"
							? e.english
							: catName === "apps"
								? e.key.toUpperCase() + "　" + e.english
								: catName === "cases"
									? e.evidence_ja.join(" ")
									: e.turns[1].en;
					const opts = await p.locator("#buttons button").allTextContents();
					const n = opts.findIndex(
						(x) => x.slice(x.indexOf("　") + 1) === answer,
					);
					assert.notEqual(n, -1, e.key);
					await pass(String(n + 1));
				}
				await home();
			}
		}
		for (const [key, c] of Object.entries(cat.cases)) {
			await open(key);
			for (const line of c.events) {
				const [, id, op, ...args] = line.split(/\s+/);
				if (key !== "journal-review" || !op.startsWith("verify-")) {
					await pass([op, ...args].join(" "));
					continue;
				}
				const review = p.locator("#lesson-review-desk");
				if (op === "verify-submit") {
					await review.getByLabel("証憑参照").fill("FEE-731");
					await review
						.getByLabel("仕訳明細")
						.fill("5100.ASSY D 45000\n1000 C 45000");
					await review
						.getByRole("button", { name: "確認を依頼", exact: true })
						.press("Enter");
				} else if (op === "verify-resubmit") {
					await review.getByLabel("転記日", { exact: true }).fill(args[3]);
					await review
						.getByLabel("仕訳明細")
						.fill("5100.ASSY D 4500\n1000 C 4500");
					await review
						.getByRole("button", { name: "修正した仕訳を再申請" })
						.press("Enter");
				} else {
					await review
						.getByRole("button", {
							name: op === "verify-reject" ? "差し戻す" : "承認して転記",
						})
						.press("Enter");
				}
				await p.locator("#line").waitFor({ state: "hidden" });
				if (id === "CHECK-2")
					assert.match(await read("screen"), /Failed.*PERIOD-CLOSED/);
				if (id === "CHECK-3") assert.match(await read("screen"), /CHECK-3.GL/);
				await next();
			}
			if (key === "plant-services") {
				await enter(
					"SELECT LAB_ID, RACCT, RCNTR, SCNTR, HSL FROM ACDOCA WHERE RCNTR = 'ASSY' AND SCNTR = 'UTIL' ORDER BY BUDAT",
				);
				assert.match(
					await read("screen"),
					/EST[\s\S]*UNDO[\s\S]*METER\s+5100\s+ASSY\s+UTIL/,
				);
			}
			await pass("REPORT " + c.dispatch.date + " " + c.dispatch.report);
			await pass(c.dispatch.answer);
			if (key === "journal-review") {
				const periods = p.locator("#lesson-period-desk");
				await periods.getByRole("heading", { name: /2026-07.*Open/ }).waitFor();
				await periods.getByLabel("照会の基準日").fill("2026-08-01");
				await periods
					.getByRole("button", { name: "期間を照会" })
					.press("Enter");
				await periods
					.getByRole("heading", { name: /2026-07.*Closed/ })
					.waitFor();
				await periods
					.getByText("2026-07-31　JUL-CLOSE", { exact: true })
					.press("Enter");
				await periods
					.getByRole("cell", { name: "JUL-CLOSE", exact: true })
					.waitFor();
				await pass("JUL-CLOSE");
			}
			await home();
		}
		for (const [id, c] of [
			["monthly", cat.monthly],
			["annual", cat.annual[seed % cat.annual.length]],
		]) {
			await open(id);
			await enter("CHECK");
			assert.match(await read("feedback"), /再照会/);
			if (id === "monthly") {
				for (const event of c.events)
					await enter(
						"POST " + event.replace("reverse FEE-82", "reverse FEE-81"),
					);
				await enter("CHECK");
				assert.match(await read("feedback"), /元伝票との関係/);
				await enter("RESTORE START");
			}
			const ids = new Map();
			for (const [i, event] of c.events.entries()) {
				const [date, original, kind, ...args] = event.split(/\s+/);
				const doc = id === "annual" ? "NEW-" + i : original;
				const line = [
					date,
					doc,
					kind,
					...args.map((a) => ids.get(a) || a),
				].join(" ");
				ids.set(original, doc);
				await enter("POST " + line);
				assert.equal(await read("feedback"), "");
			}
			await pass("CHECK");
			const down = p.waitForEvent("download");
			await p.getByRole("button", { name: "提出した SQLite を保存" }).focus();
			await p.keyboard.press("Enter");
			const file = path.join(tmp, id + ".db");
			await (await down).saveAs(file);
			// Use the project's independent Python grader on the actual downloaded DB.
			const env = { ...process.env, PYTHONPATH: path.join(root, "exam") };
			const code = `import sys; from pathlib import Path; import grade; from year_end import Case, assess
p=Path(sys.argv[1]); binary=Path(sys.argv[2]); seed=int(sys.argv[3])
if seed:
 with grade.snapshot_of(p,binary) as saved,grade.readonly(saved) as db: marks=assess(Case.generate(seed),binary,db,saved)
else: marks=grade.grade(p,binary)
assert sum(m[0] for m in marks)==100,marks`;
			execFileSync(
				"python3",
				[
					"-c",
					code,
					file,
					path.join(root, "target/debug/erp"),
					id === "monthly" ? "0" : c.title.split("・")[1],
				],
				{ env },
			);
			await home();
		}
		assert.equal(
			await p.locator("#meter").evaluate((e) => e.value),
			await p.locator("#meter").evaluate((e) => e.max),
		);
		const transfer = p.locator(".handbook");
		await transfer.locator("summary").focus();
		await p.keyboard.press("Enter");
		const exporting = p.waitForEvent("download");
		await p.locator("#handbook-save").focus();
		await p.keyboard.press("Enter");
		const handbook = path.join(tmp, "handbook.json");
		await (await exporting).saveAs(handbook);
		const hand = JSON.parse(fs.readFileSync(handbook));
		assert.ok(JSON.parse(hand.data).records.restore.backup);
		const other = await browser.newPage();
		await other.goto(url + "?mode=course");
		const gate2 = other.getByRole("button", { name: "Open the page" });
		if (await gate2.isVisible()) await gate2.click();
		await other.locator("#resume").waitFor();
		await other.locator(".handbook summary").focus();
		await other.keyboard.press("Enter");
		await other.locator("#handbook-file").setInputFiles({
			name: "corrupt.json",
			mimeType: "application/json",
			buffer: Buffer.from(JSON.stringify({ ...hand, sha256: "bad" })),
		});
		await other.waitForFunction(() =>
			document.querySelector("#handbook-status").textContent.includes("照合値"),
		);
		assert.ok(await other.locator("#handbook-apply").isHidden());
		await other.locator("#handbook-file").setInputFiles(handbook);
		await other.locator("#handbook-apply").waitFor();
		await other.keyboard.press("Enter");
		await other.waitForFunction(() =>
			document.getElementById("overall")?.textContent.startsWith("修了"),
		);
		assert.equal(
			await other.locator("#meter").evaluate((e) => e.value),
			await p.locator("#meter").evaluate((e) => e.value),
		);
		assert.equal(
			await other.evaluate(
				() => JSON.parse(localStorage.getItem("erp-lab-academy-2")).seed,
			),
			seed,
		);
		await other.close();
		assert.deepEqual(errors, []);
		assert.ok(
			await p.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		console.log(
			"All " +
				(await read("overall")) +
				"; source sections, dictionary, " +
				Object.keys(cat.cases).length +
				" ledgers, BASIS recovery, SQL, offline code and two independently graded exams passed.",
		);
	} finally {
		await browser?.close();
		server?.close();
		fs.rmSync(tmp, { recursive: true, force: true });
	}
}
main().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
