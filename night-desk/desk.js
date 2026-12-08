const $ = (id) => document.getElementById(id);
const codes = {
	FBL5N: "得意先番号",
	F110: "2026-07-31付の支払案 ID",
	FBL1N: "仕入先番号",
	FBL3N: "G/L 勘定番号",
	FB03: "会計伝票番号",
	ME23N: "発注番号",
};
const turns = ["夜の受付", "夜間の支払照会", "工場の月末照合", "朝の引継ぎ"];
let cases = [],
	index = 0,
	stage = "welcome",
	documents = new Set(),
	archive = [],
	pending = "",
	mistake = false,
	score = 0,
	selected = null;
let seed = 0;
function skyline(hour) {
	const ctx = $("sky").getContext("2d");
	if (!ctx) return;
	const palettes = [
		["#242747", "#404566", "#a88887"],
		["#151d39", "#2d385a", "#67617c"],
		["#161c32", "#263456", "#515675"],
		["#242847", "#554661", "#ae797d"],
		["#3f4565", "#ad7881", "#efb693"],
	];
	const colors = palettes[hour];
	const fill = (c, x, y, w, h) => {
		ctx.fillStyle = c;
		ctx.fillRect(x, y, w, h);
	};
	for (let i = 0; i < 12; i++)
		fill(colors[Math.floor(i / 4)], 0, i * 11, 960, 11);
	for (let i = 0; i < 64; i++)
		fill("#cfc5bc", (i * 149 + 37) % 960, (i * 31 + 5) % 54, 2, 1);
	fill("#ffdb9c", 725 - hour * 65, 14, 16, 16);
	fill("#ffdb9c", 722 - hour * 65, 17, 22, 10);
	for (let i = 0; i < 43; i++) {
		const x = i * 23,
			y = 48 + ((i * 17) % 32);
		fill("#30394f", x, y, 22, 100);
		for (let k = 0; k < 4; k++)
			if ((i + k) % 3 === 1) fill("#ac9a82", x + 4 + k * 4, y + 6, 2, 3);
	}
	for (let i = 0; i < 9; i++) {
		const x = i * 125 - 32,
			y = 80 + (i % 3) * 5;
		fill("#172438", x, y, 124, 44);
		for (let j = 0; j < 16; j++) fill("#172438", x + j * 3, y - j, 4, j + 1);
		for (let j = 0; j < 12; j++) {
			fill("#485465", x + 8 + j * 9, y + 7, 7, 7);
			if ((i + j) % 4 !== 0) fill("#e0b784", x + 9 + j * 9, y + 8, 5, 5);
		}
	}
	for (const x of [82, 420, 454, 812]) {
		fill("#20293c", x, 42, 8, 50);
		fill("#cf8f7e", x, 48, 8, 3);
		fill("#20293c", x - 1, 40, 10, 3);
	}
	fill("#121c2e", 0, 112, 960, 12);
	for (let x = 0; x < 960; x += 29) fill("#556278", x, 116, 16, 2);
}
function node(tag, text, cls) {
	const n = document.createElement(tag);
	n.textContent = text;
	if (cls) n.className = cls;
	return n;
}
function button(text, fn, cls) {
	const b = node("button", text, cls);
	b.type = "button";
	b.addEventListener("click", fn);
	return b;
}
function screen(name) {
	for (const id of ["welcome", "game", "end"]) $(id).hidden = id !== name;
}
function output(title) {
	const heading = node("h2", title);
	$("output").replaceChildren(heading);
	return heading;
}
function say(text) {
	$("output").append(node("p", text));
}
function notify(text) {
	$("output").querySelector(".notice")?.remove();
	$("output").append(node("p", text, "notice"));
}
function command(label = "T-code", example = "T-code または HELP") {
	$("command-form").hidden = false;
	$("prompt").textContent = label;
	$("cmd").value = "";
	$("cmd").placeholder = example;
	$("cmd").focus();
}
function trail() {
	const c = cases[index];
	$("trail").textContent = documents.size
		? [...documents]
				.map((d) => d.code + "　" + (d.key || "添付メール") + "　✓")
				.join("　／　")
		: "調査前。取引先や勘定に合う照会を選んでください。";
	$("reply").textContent =
		"担当者に返答　" + documents.size + "/" + c.files.length;
}
function start() {
	const requested = new URLSearchParams(location.search).get("shift");
	seed =
		stage === "welcome" && requested && /^\d{1,9}$/.test(requested)
			? Number(requested)
			: Math.floor(Math.random() * 999999999);
	cases = makeShift(seed);
	index = 0;
	score = 0;
	archive = [];
	screen("game");
	caseStart();
}
function caseStart() {
	const c = cases[index];
	documents = new Set();
	mistake = false;
	pending = "";
	stage = "lookup";
	$("reply").hidden = false;
	$("sender").textContent = c.time + "　" + c.desk;
	$("title").textContent = c.title;
	$("message").textContent = c.message;
	$("context").textContent = c.context;
	const [termKey, english, japanese] = c.term;
	const word = $("case-term");
	word.hash = "glossary-" + termKey;
	word.textContent = english + "（" + japanese + "）↗";
	word.title = "辞典を別タブで開く";
	$("position").textContent = "案件 " + (index + 1) + " / 4　" + turns[index];
	$("points").textContent = score + " pt";
	skyline(index);
	trail();
	output("基準日　2026-07-31");
	say(
		index === 0
			? "得意先明細を調べよう。手帳は ?、添付メールは MAIL で開けます。"
			: "照会先を選んでください。コードを思い出すには ? で手帳を開けます。",
	);
	command();
}
function readFile(file) {
	documents.add(file);
	stage = "lookup";
	pending = "";
	trail();
	output(file.code + "　" + file.heading);
	const wrap = node("div", "", "data"),
		table = document.createElement("table"),
		head = table.createTHead().insertRow();
	for (const title of file.headers) head.append(node("th", title));
	const body = table.createTBody();
	for (const row of file.rows) {
		const tr = body.insertRow();
		for (const val of row) tr.append(node("td", val));
	}
	wrap.append(table);
	$("output").append(wrap);
	if (file.foot) say(file.foot);
	if (documents.size === cases[index].files.length)
		say("照会完了。REPLY で調査結果を返答できます。");
	command();
}
function lookup(code, key) {
	const f = cases[index].files.find((f) => f.code === code && f.key === key);
	if (f) {
		readFile(f);
		return;
	}
	stage = "key";
	pending = code;
	output(code + "　照会条件");
	if (key)
		say(
			"この当直資料には該当する明細がありません。番号または照会先を確認してください。",
		);
	say("会社コード L001　／　会計年度 2026　／　基準日 2026-07-31");
	command(codes[code], "照会キーを入力　／　Esc で戻る");
}
function desk() {
	pending = "";
	stage = "lookup";
	output("照会端末");
	say("同じ証憑は何度でも照会できます。");
	command();
}
function reply() {
	if (!["lookup", "key", "choice", "proof"].includes(stage)) return;
	if (documents.size !== cases[index].files.length) {
		notify(
			"未確認の資料があります。" +
				cases[index].files
					.filter((f) => !documents.has(f))
					.map((f) =>
						f.code === "MAIL"
							? "添付メール"
							: {
									FBL1N: "仕入先明細",
									FBL5N: "得意先明細",
									FBL3N: "G/L 勘定明細",
									FB03: "会計伝票",
									ME23N: "発注履歴",
									F110: "支払案",
								}[f.code],
					)
					.join("、") +
				"を照会してください。",
		);
		$("cmd").focus();
		return;
	}
	stage = "choice";
	$("command-form").hidden = true;
	output("担当者にどう返答しますか？");
	for (const c of cases[index].choices)
		$("output").append(button(c.text, () => choose(c), "option"));
	$("output").querySelector("button").focus();
}
function choose(c) {
	if (c.reason) {
		mistake = true;
		notify(c.reason + "　↑ ↓ で選び直すか、Esc で再照会できます。");
		return;
	}
	selected = c;
	stage = "proof";
	output("返答に根拠を添える");
	say(c.text);
	command(cases[index].proof, "数値を入力");
}
function finishCase() {
	const c = cases[index],
		points = mistake ? 70 : 100;
	archive.push([c.title, points]);
	score += points;
	stage = "solved";
	$("points").textContent = score + " pt";
	$("reply").hidden = true;
	$("command-form").hidden = true;
	const seal = output("");
	seal.className = "handover-stamp";
	receiptEffect("handover", seal);
	seal.append("　＋" + points + " pt");
	say(selected.text + "\n" + c.proof + "　" + c.answer + "\n" + c.note);
	const next = button(
		index === 3 ? "朝の引継簿を開く　↵" : "次の着信へ　↵",
		() => {
			if (index === 3) end();
			else {
				index++;
				caseStart();
			}
		},
	);
	const ref = node(
		"a",
		"Public Edition 関連アプリ　" + c.app + " · " + c.appName,
	);
	ref.href = "https://niikei.github.io/erp-lab/#app-" + c.app.toLowerCase();
	ref.target = "_blank";
	ref.rel = "noopener";
	$("output").append(next, node("p", ""));
	$("output").lastChild.append(ref);
	next.focus();
}
function end() {
	stage = "end";
	screen("end");
	skyline(4);
	$("summary").textContent =
		score +
		" / 400 pt　" +
		(score === 400 ? "四件とも初回で解決。" : "四件の調査が完了。") +
		"　当直番号 " +
		seed +
		"。次の当直では証憑が入れ替わります。";
	$("results").replaceChildren(
		...archive.map(([title, p]) => node("li", title + "　" + p + " pt")),
	);
	playDeskSound("complete");
	if (localRecordsAllowed) {
		try {
			const best = Math.max(
				score,
				Number(localStorage.getItem("erp-night-best")) || 0,
			);
			localStorage.setItem("erp-night-best", best);
		} catch {}
	}
	$("again").focus();
}
function guide() {
	$("manual").showModal();
	$("close-manual").focus();
}
$("start").onclick = start;
$("again").onclick = start;
$("reply").onclick = reply;
for (const el of document.querySelectorAll(".guide")) el.onclick = guide;
$("close-manual").onclick = () => $("manual").close();
$("command-form").addEventListener("submit", (e) => {
	e.preventDefault();
	const raw = $("cmd").value.normalize("NFKC").trim().toUpperCase();
	if (!raw) return;
	$("cmd").select();
	if (raw === "HELP" || raw === "?") {
		$("cmd").value = "";
		guide();
		return;
	}
	if (stage === "proof") {
		if (raw.replace(/[, ]/g, "") === cases[index].answer) finishCase();
		else {
			mistake = true;
			notify(
				"根拠の数値が一致しません。入力し直すか、Esc で証憑を読み直してください。",
			);
			$("cmd").select();
		}
		return;
	}
	const parts = raw.replace(/^\/N/, "").split(/\s+/),
		[code, key] = parts;
	if (code === "REPLY") {
		reply();
		return;
	}
	if (code === "MAIL") {
		const f = cases[index].files.find((f) => f.code === "MAIL");
		if (f) readFile(f);
		else {
			notify("この案件に添付メールはありません。");
			$("cmd").select();
		}
		return;
	}
	if (Object.hasOwn(codes, code)) {
		if (parts.length > 2) {
			notify("照会先と番号を一つずつ指定してください。");
			return;
		}
		lookup(code, key || "");
		return;
	}
	if (stage === "key") {
		lookup(pending, raw);
		return;
	}
	notify("未登録のコマンドです。? で手帳を開けます。");
	$("cmd").select();
});
document.addEventListener("keydown", (e) => {
	if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || $("manual").open)
		return;
	if (e.key === "F1" && !$("game").hidden) {
		e.preventDefault();
		if (!e.repeat) $("case-term").click();
		return;
	}
	if (e.key === "?") {
		e.preventDefault();
		guide();
		return;
	}
	if (
		e.key === "Escape" &&
		["lookup", "key", "choice", "proof"].includes(stage)
	) {
		e.preventDefault();
		desk();
		return;
	}
	if (stage === "choice" && ["ArrowDown", "ArrowUp"].includes(e.key)) {
		const opts = [...document.querySelectorAll(".option")];
		const i = opts.indexOf(document.activeElement);
		e.preventDefault();
		opts[
			(i + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length
		].focus();
	}
});
if (localRecordsAllowed) {
	try {
		const best = localStorage.getItem("erp-night-best");
		if (best) $("best").textContent = "自己最高 " + best + " / 400 pt";
	} catch {}
}
skyline(0);
$("start").focus();
