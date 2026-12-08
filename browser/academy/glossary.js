// Link to a real dictionary destination even when readers open a new tab.
const referenceUrl = "https://niikei.github.io/erp-lab/";
const fieldTerms = {
	company: "company-code",
	type: "journal-entry-type",
	docDate: "journal-entry-date",
	postingDate: "posting-date",
	currency: "transaction-currency",
	reference: "reference-document-number",
	key: "posting-key",
	account: "general-ledger-account",
	amount: "amount-in-transaction-currency",
};
const vocabulary = new Map(book.dictionary.terms.map((t) => [t.key, t]));
const termFold = (s) =>
	s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const indexedTerms = book.dictionary.terms.map((t) => ({
	key: t.key,
	label: t.english + "　" + t.japanese,
	names: [t.english, t.japanese, t.reading, t.key, ...t.aliases].map(termFold),
}));
const dialogues = new Map(
	book.dictionary.dialogues.map((d) => ["dialogue-" + d.key, d]),
);
const indexedDialogues = Array.from(dialogues, ([key, d]) => ({
	key,
	label:
		(d.system_messages.map((m) => m.code).join(" / ") || "会話") +
		"　" +
		d.japanese,
	names: [
		d.english,
		d.japanese,
		...d.keywords,
		...d.system_messages.flatMap((m) => [
			m.code,
			m.code.replace(/\s/g, ""),
			m.en,
			m.ja,
		]),
	].map(termFold),
}));
let returnTo;
function termLink(text, key, field) {
	const a = document.createElement("a");
	a.textContent = text;
	a.href = referenceUrl + "#glossary-" + key;
	a.className = "term-link";
	a.target = "_blank";
	a.rel = "noopener";
	a.onclick = (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
		e.preventDefault();
		openGlossary(key, field || a);
	};
	return a;
}
function glossaryField(caption, input, key) {
	if (!key) {
		const label = element("label", caption);
		label.append(input);
		return label;
	}
	const field = element("div", "");
	field.className = "proposal-term-field";
	input.setAttribute("aria-label", caption);
	input.dataset.term = key;
	field.append(termLink(caption, key, input), input);
	return field;
}
// Use unambiguous phrases in prose; raw commands and typed answers stay intact.
const proseTerms = new Map([
	["ジョブログ", "job-log"],
	["整備伝票", "account-maintenance-document"],
	["標準価格", "standard-price"],
	["価格差異", "price-difference"],
	["伝票タイプ", "journal-entry-type"],
	["Document Type", "journal-entry-type"],
	["Document Date", "journal-entry-date"],
	["Posting Date", "posting-date"],
	["Reference", "reference-document-number"],
	["会社コード", "company-code"],
	["転記キー", "posting-key"],
	["証憑日", "journal-entry-date"],
	["転記日", "posting-date"],
	["基準日", "key-date"],
	["試算表", "trial-balance"],
	["借方", "debit"],
	["貸方", "credit"],
	["資金プーリング", "cash-pooling"],
	["銀行照合表", "bank-reconciliation"],
	["銀行明細行", "bank-statement-item"],
	["銀行明細", "bank-statement"],
	["未消込明細", "open-item"],
]);
const prosePattern = new RegExp([...proseTerms.keys()].join("|"), "g");
function linkTerms(node) {
	if (!node) return;
	const text = node.textContent,
		seen = new Set();
	let end = 0;
	const parts = document.createDocumentFragment();
	for (const m of text.matchAll(prosePattern)) {
		const key = proseTerms.get(m[0]);
		if (seen.has(key)) continue;
		seen.add(key);
		parts.append(text.slice(end, m.index), termLink(m[0], key));
		end = m.index + m[0].length;
	}
	if (end) {
		parts.append(text.slice(end));
		node.replaceChildren(parts);
	}
}
function dialogueBody(d) {
	const body = element("div", "");
	body.className = "term-conversation";
	for (const m of d.system_messages) {
		const source = book.dictionary.sources.find((s) => s.id === m.source);
		const link = element("a", "SAP の出典 ↗");
		link.href = source.url;
		link.target = "_blank";
		link.rel = "noopener";
		const english = element("p", m.en);
		english.lang = "en";
		body.append(
			element("h5", "SAP の表示　" + m.code),
			english,
			element("p", "本書訳　" + m.ja),
			link,
		);
	}
	const title = element("p", d.english);
	title.lang = "en";
	body.append(element("h5", "教材の英日会話"), title);
	for (const turn of d.turns) {
		const english = element("p", turn.en);
		english.lang = "en";
		body.append(
			element("h5", turn.role_en + " ／ " + turn.role_ja),
			english,
			element("p", turn.ja),
		);
	}
	return body;
}
function renderTerm(key) {
	const panel = $("term-content");
	panel.replaceChildren();
	const d = dialogues.get(key);
	if (d) {
		panel.append(element("h3", d.japanese), dialogueBody(d));
		return;
	}
	const t = vocabulary.get(key);
	if (!t) {
		panel.append(element("p", "一致する項目がありません。"));
		return;
	}
	const title = element("h3", t.english);
	title.lang = "en";
	panel.append(title, element("p", t.japanese + "　·　" + t.reading));
	if (t.aliases.length)
		panel.append(element("p", "別名　" + t.aliases.join(" / ")));
	const definition = element("p", t.definition),
		example = element("p", t.example_en);
	definition.lang = "en";
	example.lang = "en";
	panel.append(
		element("h4", "定義"),
		element("p", t.definition_ja),
		definition,
		element("h4", "用例"),
		example,
		element("p", t.example_ja),
	);
	const related = book.dictionary.dialogues.filter((d) =>
		d.term_keys.includes(key),
	);
	if (related.length)
		panel.append(element("h4", "現場での使い方（教材の英日会話）"));
	for (const d of related) {
		const details = element("details", "");
		details.append(element("summary", d.japanese), dialogueBody(d));
		panel.append(details);
	}
	const more = element("a", "辞典全体でこの項目を開く ↗");
	more.href = referenceUrl + "#glossary-" + key;
	more.target = "_blank";
	more.rel = "noopener";
	panel.append(more);
}
function searchTerms(selected) {
	const needle = termFold($("term-query").value),
		list = $("term-results");
	const matches = [...indexedTerms, ...indexedDialogues]
		.filter(({ names }) => names.some((n) => n.includes(needle)))
		.sort(
			(a, b) =>
				Number(b.names.includes(needle)) - Number(a.names.includes(needle)) ||
				Number(dialogues.has(a.key)) - Number(dialogues.has(b.key)) ||
				a.label.localeCompare(b.label, "en"),
		);
	list.replaceChildren(
		...matches.map((entry) => new Option(entry.label, entry.key)),
	);
	list.size = Math.max(2, Math.min(4, matches.length));
	list.disabled = matches.length === 0;
	if (matches.length) {
		if (selected || needle) list.value = selected || matches[0].key;
		else list.selectedIndex = -1;
	}
	$("term-count").textContent = "検索結果　" + matches.length + " 件";
	if (matches.length && list.selectedIndex < 0)
		$("term-content").replaceChildren();
	else renderTerm(list.value);
}
function openGlossary(key, origin) {
	returnTo = origin || document.activeElement;
	if (recallTrack()) withBook(flagReview, true);
	const dialog = $("term-dialog"),
		finder = $("term-finder");
	if (!dialog.open) dialog.showModal();
	finder.open = !key;
	$("term-query").value = "";
	searchTerms(key);
	(key ? $("term-close") : $("term-query")).focus();
}
function initGlossary() {
	const dialog = $("term-dialog"),
		launch = $("term-search");
	launch.hidden = false;
	launch.onclick = () => openGlossary(null, launch);
	$("term-query").oninput = () => searchTerms();
	$("term-query").onkeydown = (e) => {
		if (
			!e.isComposing &&
			["Enter", "ArrowDown"].includes(e.key) &&
			!$("term-results").disabled
		) {
			e.preventDefault();
			const list = $("term-results");
			if (list.selectedIndex < 0) {
				list.selectedIndex = 0;
				renderTerm(list.value);
			}
			list.focus();
		}
	};
	$("term-results").onchange = () => renderTerm($("term-results").value);
	function closeGlossary() {
		dialog.close();
		if (returnTo?.isConnected) returnTo.focus();
		returnTo = null;
	}
	$("term-close").onclick = closeGlossary;
	dialog.addEventListener("cancel", (event) => {
		event.preventDefault();
		closeGlossary();
	});
	document.addEventListener("keydown", (e) => {
		if (
			e.key !== "F1" ||
			e.altKey ||
			e.metaKey ||
			e.ctrlKey ||
			e.isComposing ||
			dialog.open
		)
			return;
		e.preventDefault();
		openGlossary(e.target.dataset?.term, e.target);
	});
}
