// The dictionary, quiz hints and recall drills share the same bilingual entries.
const pairedRecallTag = "英日 → ドイツ語 → コード";
const rootDirections = {
	"meaning-de": "英日 → ドイツ語",
	"meaning-code": "英日 → コード",
	"de-code": "ドイツ語 → コード",
	"code-de": "コード → ドイツ語",
};
const rootsByCode = new Map(
	rootEntries.map((entry) => {
		entry.german = entry.marked.replaceAll("[", "").replaceAll("]", "");
		return [entry.code, entry];
	}),
);
function rootForCard(card) {
	const code = card.rootCode || card.fullCode || card.answer;
	return rootsByCode.get(code.split("-").at(-1));
}
function germanAscii(text) {
	return text
		.toLowerCase()
		.replaceAll("ä", "ae")
		.replaceAll("ö", "oe")
		.replaceAll("ü", "ue")
		.replaceAll("ß", "ss");
}
for (const entry of rootEntries) {
	const key = "root/" + entry.code;
	quizTerms.set(key, {
		english: entry.english,
		japanese: entry.japanese,
		definition_ja: entry.parts,
	});
	for (const [direction, tag] of Object.entries(rootDirections)) {
		const fromMeaning = direction.startsWith("meaning-");
		const germanAnswer = direction.endsWith("-de");
		const label = (item) => (germanAnswer ? item.german : item.code);
		const kind = {
			表: "テーブル名",
			列: "列名",
			値: "項目と値の組",
			"T-code": "取引コード",
		}[entry.kind];
		const meaning = entry.english + "（" + entry.japanese + "）";
		const table =
			entry.kind === "列" &&
			fieldGroups.find((group) =>
				group.fields.some(([field]) => field === entry.code),
			);
		const prompt = fromMeaning
			? meaning +
				(germanAnswer ? " のドイツ語名は？" : " に対応する" + kind + "は？")
			: germanAnswer
				? entry.code + "（" + entry.english + "）をドイツ語でどう表す？"
				: "「" +
					entry.german +
					"」（" +
					entry.japanese +
					"）に対応する" +
					kind +
					"は？";
		// Both BKPF-BUKRS and ACDOCA-RBUKRS are called Buchungskreis.
		const question =
			table && !germanAnswer ? table.table + " で " + prompt : prompt;
		dispatchCards.push({
			id: direction + "/" + entry.code,
			rootCode: entry.code,
			...(table && fromMeaning
				? { tableCode: table.table, context: table.table + " · " + table.title }
				: {}),
			direction,
			desk: "語源辞典",
			kind: "語源",
			level: fromMeaning
				? entry.german.includes(" ")
					? 3
					: entry.kind === "値"
						? 1
						: 2
				: germanAnswer
					? 2
					: 1,
			tags: fromMeaning
				? [
						tag,
						pairedRecallTag,
						entry.kind,
						...(quizTerms.get(entry.code.toLowerCase().replace("=", "-"))
							?.areas || []),
					]
				: ["語源", tag, entry.kind],
			question,
			answer: label(entry),
			aliases: germanAnswer
				? [
						germanAscii(entry.german),
						...(entry.also || []).flatMap((name) => [name, germanAscii(name)]),
					]
				: entry.kind === "値"
					? [entry.code.split("=")[1]]
					: table
						? [table.table + "-" + entry.code]
						: [],
			alternatives: plausible(
				rootEntries,
				entry,
				label,
				(other) => other.kind === entry.kind,
			),
			explanation: entry.english + "（" + entry.japanese + "）",
			example: entry.exampleEn + "　" + entry.exampleJa,
			termKeys: [key],
		});
	}
}
// Code-only recall also covers entries without a documented German name.
const technicalTerms = quizReference.terms.filter((t) =>
	technicalDomains.includes(t.domain),
);
for (const term of technicalTerms) {
	const code = term.key.toUpperCase();
	if (rootsByCode.has(code) || term.domain === "コード値") continue;
	dispatchCards.push({
		id: "meaning-code/" + code,
		technicalCode: code,
		desk: deskFor(term.areas[0]),
		kind: term.domain,
		tags: [rootDirections["meaning-code"], term.domain, ...term.areas],
		question:
			term.english.replace(/ \([^()]+\)$/, "") +
			"（" +
			term.japanese +
			"）に対応する" +
			term.domain +
			"は？",
		answer: code,
		alternatives: plausible(
			technicalTerms.filter((t) => t.domain === term.domain),
			term,
			(t) => t.key.toUpperCase(),
			(t) => t.areas.includes(term.areas[0]),
		),
		explanation: term.definition_ja,
		example: term.example_en + "　" + term.example_ja,
		article: "glossary-" + term.key,
		termKeys: [term.key],
		level: 2,
	});
}
function rootElement(tag, text) {
	const node = document.createElement(tag);
	node.textContent = text;
	return node;
}
function rootLink(label, url, newTab = false) {
	const link = rootElement("a", label);
	link.href = url;
	if (newTab) {
		link.target = "_blank";
		link.rel = "noopener";
	}
	return link;
}
function rootDetail(entry, review = false) {
	const section = rootElement("div", "");
	section.className = "root-detail";
	const title = rootElement("p", "");
	title.append(
		rootElement("code", entry.code),
		"　",
		germanPronunciation.wordButton(entry.marked),
	);
	section.append(title);
	if (review)
		section.append(
			rootElement("strong", entry.english + "（" + entry.japanese + "）"),
		);
	if (entry.mnemonic) {
		const cue = rootElement("p", "");
		cue.className = "root-mnemonic";
		cue.append(
			rootElement("strong", "綴りの覚え方"),
			rootElement("br", ""),
			entry.mnemonic,
		);
		section.append(cue);
	}
	const parts = rootElement("p", "");
	if (entry.kind === "表")
		germanPronunciation.append(parts, entry.parts, entry.german);
	else parts.textContent = entry.parts;
	section.append(parts);
	if (entry.also) {
		const names = rootElement("small", "別表記　");
		for (const name of entry.also)
			names.append(germanPronunciation.wordButton(name), " ");
		section.append(names);
	}
	const usage = rootElement("p", "");
	usage.className = "root-example";
	const en = rootElement("span", entry.exampleEn);
	en.lang = "en";
	usage.append(en, rootElement("br", ""), entry.exampleJa);
	section.append(usage);
	const links = rootElement("p", "");
	links.className = "root-links";
	links.append(rootLink("SAP の資料", entry.source, true));
	if (entry.journalField) {
		links.append(
			rootLink(
				"元帳の列を比較",
				"https://niikei.github.io/erp-lab/book/#ledger-fields",
				true,
			),
		);
	}
	if (review)
		links.append(
			rootLink(
				"語源辞典で開く",
				"?lexicon=" + encodeURIComponent(entry.code),
				true,
			),
		);
	section.append(links);
	return section;
}
function openRootDictionary(initial) {
	document.getElementById("quiz-main").hidden = true;
	document.getElementById("root-dictionary").hidden = false;
	document.title = "SAP 語源辞典 ｜ ERP Lab";
	const search = document.getElementById("root-search");
	const results = document.getElementById("root-results");
	search.value = initial;
	function render() {
		germanPronunciation.stop();
		const query = germanAscii(search.value.normalize("NFKC").trim()).replace(
			/^([a-z0-9_]+)\.([a-z0-9_]+)$/,
			"$1-$2",
		);
		const terms = query.split(/\s+/).filter(Boolean);
		const [table, field] = query.toUpperCase().split("-");
		const qualified = fieldGroups
			.find((group) => group.table === table)
			?.fields.find(([code]) => code === field)?.[0];
		const entries = rootEntries.filter((entry) => {
			const haystack = germanAscii(
				[
					entry.code,
					entry.german,
					...(entry.also || []),
					entry.english,
					entry.japanese,
					entry.kind,
					entry.keywords,
					entry.journalField ? "ACDOCA" : "",
				].join(" "),
			);
			return (
				terms.every((term) => haystack.includes(term)) ||
				entry.code === qualified
			);
		});
		function exact(entry) {
			return [entry.code.toLowerCase(), germanAscii(entry.german)].includes(
				query,
			);
		}
		entries.sort((a, b) => Number(exact(b)) - Number(exact(a)));
		document.getElementById("root-count").textContent = entries.length
			? entries.length + " 件 ／ 全 " + rootEntries.length + " 件"
			: "該当する項目はありません。短い綴りでも検索できます。";
		results.replaceChildren();
		for (const [i, entry] of entries.entries()) {
			const row = document.createElement("details");
			const summary = rootElement("summary", "");
			summary.append(
				rootElement("code", entry.code),
				"　",
				entry.english,
				"（",
				entry.japanese,
				"）",
				rootElement("small", entry.german + " · " + entry.kind),
			);
			row.append(summary, rootDetail(entry));
			row.open = exact(entry) || i === 0;
			results.append(row);
		}
	}
	search.addEventListener("input", render);
	render();
}
