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
const termFold = (s) => s.normalize("NFKC").trim().toLowerCase();
const indexedTerms = book.dictionary.terms.map((t) => ({
	t,
	names: [t.english, t.japanese, t.reading, t.key, ...t.aliases].map(termFold),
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
// Use unambiguous phrases in prose; raw commands and typed answers stay intact.
const proseTerms = new Map([
	["ジョブログ", "job-log"],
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
function renderTerm(key) {
	const panel = $("term-content");
	panel.replaceChildren();
	const t = vocabulary.get(key);
	if (!t) {
		panel.append(element("p", "一致する用語がありません。"));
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
	const more = element("a", "辞典全体でこの項目を開く ↗");
	more.href = referenceUrl + "#glossary-" + key;
	more.target = "_blank";
	more.rel = "noopener";
	panel.append(more);
}
function searchTerms(selected) {
	const needle = termFold($("term-query").value),
		list = $("term-results");
	const matches = indexedTerms
		.filter(({ names }) => names.some((n) => n.includes(needle)))
		.sort(
			(a, b) =>
				Number(b.names.includes(needle)) - Number(a.names.includes(needle)) ||
				a.t.english.localeCompare(b.t.english, "en"),
		);
	list.replaceChildren(
		...matches.map(({ t }) => new Option(t.english + "　" + t.japanese, t.key)),
	);
	list.disabled = matches.length === 0;
	if (matches.length) list.value = selected || matches[0].t.key;
	$("term-count").textContent = "検索結果　" + matches.length + " 件";
	renderTerm(list.value);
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
			$("term-results").focus();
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
