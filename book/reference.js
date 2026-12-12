const data = JSON.parse(document.querySelector("#corpus").textContent);
const sources = new Map(data.sources.map((s) => [s.id, s]));
const dictionary = createDictionaryIndex(data);
const { entries, byAnchor: byKey } = dictionary;
const q = document.querySelector("#q"),
	group = document.querySelector("#group");
const area = document.querySelector("#area");
for (const tag of [...new Set(entries.flatMap(dictionary.tagsFor))].sort())
	area.add(new Option(tag, tag));
const list = document.querySelector("#list"),
	detail = document.querySelector("#detail");
let selected = byKey.get(location.hash.slice(1)) || entries[0];
function element(tag, text, cls) {
	const node = document.createElement(tag);
	if (text !== undefined) node.textContent = text;
	if (cls) node.className = cls;
	return node;
}
function rememberSelection(push = false) {
	const anchor = selected?.anchor || "";
	history[push ? "pushState" : "replaceState"](
		{ anchor, query: q.value, group: group.value, area: area.value },
		"",
		"#" + anchor,
	);
}
function focusArticle() {
	detail.focus();
	if (matchMedia("(max-width:670px)").matches)
		detail.scrollIntoView({ block: "start" });
}
function jumpTo(entry) {
	const changed = selected !== entry;
	q.value = "";
	group.value = "all";
	area.value = "";
	selected = entry;
	render(true);
	rememberSelection(changed);
	focusArticle();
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
					(/^[fw]\d{4}[a-z]?$/.test(e.key)
						? "　SAP Fiori"
						: "　SAP GUI 取引コード"),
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
	const lessons = dictionary.practice(e);
	if (lessons.length) {
		detail.append(element("h3", "この項目を演習する"));
		const box = element("div", undefined, "practice-links");
		const published =
			["https:", "http:"].includes(location.protocol) &&
			/\/erp-lab\/(?:reference\.html)?$/.test(location.pathname);
		const game = new URL(
			"play/academy.html",
			published ? location.href : "https://niikei.github.io/erp-lab/",
		);
		for (const lesson of lessons) {
			game.searchParams.set("station", lesson.station);
			const link = anchor(lesson.title + " ↗", game.href);
			link.target = "_blank";
			link.rel = "noopener";
			box.append(link);
		}
		detail.append(box);
	}
	const related = dictionary.related(e);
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
				if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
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
	detail.append(
		ul,
		anchor(
			"教科書の本文を読む",
			"https://niikei.github.io/erp-lab/book/#" + e.anchor,
		),
		"　",
		link,
	);
}
function render(keepSelection = false) {
	const matches = dictionary.search(q.value, group.value, area.value);
	if (!keepSelection || !matches.includes(selected)) selected = matches[0];
	list.replaceChildren();
	document.querySelector("#count").textContent = matches.length + " 件";
	for (const e of matches) {
		const li = element("li"),
			btn = element(
				"button",
				e.type === "app" ? e.key.toUpperCase() + "　" + e.english : e.english,
			);
		btn.append(element("small", e.japanese || e.symptom_ja));
		btn.type = "button";
		btn.dataset.key = e.anchor;
		btn.setAttribute("aria-current", String(e === selected));
		btn.tabIndex = e === selected ? 0 : -1;
		btn.addEventListener("click", () => {
			const old = list.querySelector('[aria-current="true"]');
			if (old) {
				old.setAttribute("aria-current", "false");
				old.tabIndex = -1;
			}
			const changed = selected !== e;
			selected = e;
			btn.setAttribute("aria-current", "true");
			btn.tabIndex = 0;
			rememberSelection(changed);
			display(e);
			focusArticle();
		});
		li.append(btn);
		list.append(li);
	}
	display(selected);
	const current = list.querySelector('[aria-current="true"]');
	if (current) {
		const container = list.getBoundingClientRect(),
			row = current.getBoundingClientRect();
		if (row.top < container.top) list.scrollTop += row.top - container.top;
		else if (row.bottom > container.bottom)
			list.scrollTop += row.bottom - container.bottom;
	}
}
function searchChanged() {
	render();
	rememberSelection();
}
function restoreLocation() {
	const anchor = location.hash.slice(1);
	const saved = history.state;
	const known = byKey.get(anchor);
	const restore = saved?.anchor === anchor;
	q.value = restore
		? saved.query
		: known
			? ""
			: new URLSearchParams(location.search).get("q") || "";
	group.value = restore ? saved.group : "all";
	area.value = restore ? saved.area || "" : "";
	selected = known;
	render(true);
}
q.addEventListener("input", searchChanged);
group.addEventListener("change", searchChanged);
area.addEventListener("change", searchChanged);
q.addEventListener("keydown", (e) => {
	if (
		e.isComposing ||
		e.keyCode === 229 ||
		e.altKey ||
		e.ctrlKey ||
		e.metaKey ||
		e.shiftKey ||
		!selected
	)
		return;
	if (e.key === "ArrowDown") {
		e.preventDefault();
		list.querySelector('[aria-current="true"]')?.focus();
	} else if (e.key === "Enter") {
		e.preventDefault();
		focusArticle();
	}
});
list.addEventListener("keydown", (e) => {
	if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.isComposing) return;
	const button = e.target.closest("button");
	if (!button) return;
	const item = button.parentElement;
	const next = {
		ArrowDown: item.nextElementSibling,
		ArrowUp: item.previousElementSibling,
		Home: list.firstElementChild,
		End: list.lastElementChild,
	};
	if (Object.hasOwn(next, e.key)) {
		e.preventDefault();
		(next[e.key] || item).querySelector("button").focus();
	}
});
document.addEventListener("keydown", (e) => {
	if (
		e.key === "Escape" &&
		!e.isComposing &&
		(list.contains(e.target) || detail.contains(e.target))
	) {
		e.preventDefault();
		q.focus();
	}
});
window.addEventListener("popstate", restoreLocation);
window.addEventListener("hashchange", restoreLocation);
restoreLocation();
