"use strict";
const data = JSON.parse(document.querySelector("#corpus").textContent);
const sources = new Map(data.sources.map((s) => [s.id, s]));
const entries = [
	...data.terms.map((t) => ({
		...t,
		type: "term",
		anchor: "glossary-" + t.key,
	})),
	...data.cases.map((c) => ({ ...c, type: "case", anchor: "case-" + c.key })),
	...data.dialogues.map((d) => ({
		...d,
		type: "dialogue",
		anchor: "dialogue-" + d.key,
	})),
	...data.apps.map((a) => ({ ...a, type: "app", anchor: "app-" + a.key })),
];
const byKey = new Map(entries.map((e) => [e.anchor, e]));
const q = document.querySelector("#q"),
	group = document.querySelector("#group");
const list = document.querySelector("#list"),
	detail = document.querySelector("#detail");
let selected = byKey.get(location.hash.slice(1)) || entries[0];
const fold = (text) => text.normalize("NFKC").toLowerCase().trim();
function score(e, query) {
	if (!query) return 1;
	const names = [
		e.key,
		e.english,
		e.japanese,
		e.reading,
		e.symptom_ja,
		e.area,
		...(e.aliases || e.keywords || []),
		...(e.areas || []),
		...(e.system_messages || []).flatMap((m) => [
			m.code,
			m.code.replaceAll(" ", ""),
		]),
	]
		.filter(Boolean)
		.map(fold);
	if (names.includes(query)) return 0;
	if (names.some((n) => n.includes(query))) return 1;
	const linkedNames = (e.term_keys || []).flatMap((k) => {
		const t = byKey.get("glossary-" + k);
		return [t.english, t.japanese, t.reading, ...t.aliases];
	});
	const body = [
		e.definition,
		e.definition_ja,
		e.example_en,
		e.example_ja,
		e.decision_ja,
		e.lab_ja,
		...[e.evidence_ja || []].flat(),
		...(e.turns || []).flatMap((t) => [t.role_en, t.role_ja, t.en, t.ja]),
		...(e.system_messages || []).flatMap((m) => [m.en, m.ja]),
		...linkedNames,
	]
		.filter(Boolean)
		.join(" ");
	return fold(body).includes(query) ? 2 : 3;
}
function element(tag, text, cls) {
	const node = document.createElement(tag);
	if (text !== undefined) node.textContent = text;
	if (cls) node.className = cls;
	return node;
}
function jumpTo(e, remember = true) {
	q.value = "";
	group.value = "all";
	selected = e;
	if (remember && location.hash.slice(1) !== e.anchor)
		history.pushState(null, "", "#" + e.anchor);
	render();
	detail.focus({ preventScroll: true });
}
function anchor(text, href) {
	const a = element("a", text);
	a.href = href;
	return a;
}
function display(e) {
	detail.replaceChildren();
	if (!e) {
		detail.append(element("p", "該当する項目がありません。"));
		return;
	}
	detail.append(
		element("h2", e.english),
		element("p", e.japanese || e.symptom_ja, "translation"),
	);
	if (e.type === "term") {
		const definition = element("p", e.definition, "definition");
		const example = element("p", e.example_en, "example-en");
		definition.lang = example.lang = "en";
		detail.append(
			element("p", e.domain + "　" + e.areas.join(" / "), "area"),
			definition,
			element("p", e.definition_ja),
			element("h3", "Example · 用例"),
			example,
			element("p", e.example_ja, "example-ja"),
		);
	} else if (e.type === "dialogue") {
		detail.append(
			element("h3", "現場の連絡と会話"),
			element(
				"p",
				"教材用の会話。最初の発言が担当者に届いた依頼です。",
				"area",
			),
		);
		for (const t of e.turns) {
			const turn = element("section", undefined, "turn");
			const english = element("p", t.en);
			english.lang = "en";
			turn.append(
				element("h4", t.role_en + " · " + t.role_ja),
				english,
				element("p", t.ja),
			);
			detail.append(turn);
		}
		for (const m of e.system_messages) {
			const src = sources.get(m.source);
			const english = element("p", m.en);
			english.lang = "en";
			detail.append(
				element("h3", "SAP 表示 · " + m.code),
				english,
				element("p", "本書訳　" + m.ja),
				anchor(src.title, src.url),
			);
		}
	} else if (e.type === "app") {
		detail.append(
			element(
				"p",
				e.key.toUpperCase() +
					"　" +
					e.area +
					"　SAP S/4HANA Cloud Public Edition 2608",
				"area",
			),
			element("h3", "実機で確かめること"),
			element("p", e.evidence_ja),
			element("h3", "演習帳簿で調べる"),
			element("p", e.lab_ja),
		);
	} else {
		const ul = element("ul");
		for (const text of e.evidence_ja) ul.append(element("li", text));
		detail.append(
			element("h3", "確認する証憑"),
			ul,
			element("h3", "判断の分岐"),
			element("p", e.decision_ja),
		);
	}
	const related = [];
	for (const [type, prefix, field] of [
		["term", "glossary-", "term_keys"],
		["case", "case-", "case_keys"],
		["app", "app-", "app_keys"],
	]) {
		for (const key of e[field] || []) related.push(byKey.get(prefix + key));
		if (e.type === type)
			related.push(...entries.filter((entry) => entry[field]?.includes(e.key)));
	}
	if (related.length) {
		detail.append(element("h3", "関連する項目"));
		const box = element("div", undefined, "related");
		for (const entry of related) {
			const a = anchor(
				entry.type === "app"
					? entry.key.toUpperCase() + "　" + entry.english
					: entry.type === "dialogue"
						? "会話 · " + entry.japanese
						: entry.symptom_ja || entry.english,
				"#" + entry.anchor,
			);
			a.addEventListener("click", (ev) => {
				ev.preventDefault();
				jumpTo(entry);
			});
			box.append(a);
		}
		detail.append(box);
	}
	detail.append(element("h3", "典拠"));
	const ul = element("ul", undefined, "source");
	for (const id of e.sources) {
		const src = sources.get(id),
			li = element("li");
		li.append(anchor(src.publisher + " · " + src.title, src.url));
		ul.append(li);
	}
	const page = data.pages[e.anchor],
		link = anchor(
			"教科書 " + page + " 頁を開く ↗",
			"pdf/erp-lab.pdf#page=" + page,
		);
	link.className = "jump";
	detail.append(ul, link);
}
function render() {
	const query = fold(q.value);
	const matches = entries
		.filter((e) => group.value === "all" || group.value === e.type)
		.map((e) => ({ e, rank: score(e, query) }))
		.filter((x) => x.rank < 3)
		.sort((a, b) => a.rank - b.rank);
	if (!matches.some((x) => x.e === selected && x.rank === matches[0].rank))
		selected = matches[0]?.e;
	list.replaceChildren();
	document.querySelector("#count").textContent = matches.length + " 件";
	for (const { e } of matches) {
		const li = element("li"),
			btn = element(
				"button",
				e.type === "app" ? e.key.toUpperCase() + "　" + e.english : e.english,
			);
		btn.append(element("small", e.japanese || e.symptom_ja));
		btn.type = "button";
		btn.dataset.key = e.anchor;
		btn.setAttribute("aria-current", String(e === selected));
		btn.addEventListener("click", () => {
			list
				.querySelector('[aria-current="true"]')
				?.setAttribute("aria-current", "false");
			selected = e;
			btn.setAttribute("aria-current", "true");
			if (location.hash.slice(1) !== e.anchor)
				history.pushState(null, "", "#" + e.anchor);
			display(e);
		});
		li.append(btn);
		list.append(li);
	}
	display(selected);
}
function searchChanged() {
	render();
	const anchor = selected?.anchor || "";
	if (location.hash.slice(1) !== anchor)
		history.replaceState(null, "", "#" + anchor);
}
q.addEventListener("input", searchChanged);
group.addEventListener("change", searchChanged);
window.addEventListener("hashchange", () =>
	jumpTo(byKey.get(location.hash.slice(1)) || entries[0], false),
);
render();
