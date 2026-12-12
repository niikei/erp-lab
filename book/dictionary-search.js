"use strict";
// The game and the standalone reference use the same canonical article anchors.
function createDictionaryIndex(data) {
	const entries = [];
	for (const [collection, type, prefix] of [
		["terms", "term", "glossary"],
		["cases", "case", "case"],
		["dialogues", "dialogue", "dialogue"],
		["apps", "app", "app"],
	]) {
		for (const entry of data[collection])
			entries.push({ ...entry, type, anchor: prefix + "-" + entry.key });
	}
	const tagsFor = (e) => [
		...new Set(
			[
				...(e.areas || []),
				e.area,
				e.domain,
				e.type === "app"
					? /^[fw]\d{4}[a-z]?$/.test(e.key)
						? "Fiori"
						: "取引コード"
					: undefined,
			].filter(Boolean),
		),
	];
	const byAnchor = new Map(entries.map((e) => [e.anchor, e]));
	const fold = (text) =>
		text.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
	const indexed = entries.map((entry) => {
		const messages = entry.system_messages || [];
		const titles = [
			entry.key,
			entry.english,
			entry.japanese,
			entry.symptom_ja,
			entry.reading,
			...messages.flatMap((m) => [
				m.code,
				m.code.replace(/\s/g, ""),
				m.en,
				m.ja,
			]),
		]
			.filter(Boolean)
			.map(fold);
		const aliases = [
			...(entry.aliases || []),
			...(entry.keywords || []),
			...(entry.areas || []),
			entry.area,
			entry.domain,
		]
			.filter(Boolean)
			.map(fold);
		const terms = (entry.term_keys || []).map((key) =>
			byAnchor.get("glossary-" + key),
		);
		const text = [
			entry.definition,
			entry.definition_ja,
			entry.example_en,
			entry.example_ja,
			entry.decision_ja,
			entry.lab_ja,
			...(Array.isArray(entry.evidence_ja)
				? entry.evidence_ja
				: [entry.evidence_ja]),
			...(entry.turns || []).flatMap((t) => [t.role_en, t.role_ja, t.en, t.ja]),
			...terms.flatMap((t) => [t.english, t.japanese, t.reading, ...t.aliases]),
		]
			.filter(Boolean)
			.map(fold)
			.join("\n");
		return { entry, titles, aliases, text, tags: tagsFor(entry) };
	});
	function search(input, type = "all", tag = "") {
		const query = fold(input)
			.replace(/^\/[no](?=[a-z/][a-z0-9_/]*$)/, "")
			.replace(/^([a-z0-9_]+)\.([a-z0-9_]+)$/, "$1-$2");
		const words = query.split(" ");
		const buckets = [[], [], [], [], []];
		for (const { entry, titles, aliases, text, tags } of indexed) {
			if (
				(type !== "all" && entry.type !== type) ||
				(tag && !tags.includes(tag))
			)
				continue;
			if (!query || titles.includes(query)) buckets[0].push(entry);
			else if (aliases.includes(query)) buckets[1].push(entry);
			else if (titles.some((t) => t.includes(query))) buckets[2].push(entry);
			else if (aliases.some((t) => t.includes(query))) buckets[3].push(entry);
			else if (
				text.includes(query) ||
				(words.length > 1 &&
					words.every((w) =>
						[...titles, ...aliases, text].some((field) => field.includes(w)),
					))
			)
				buckets[4].push(entry);
		}
		return buckets.flat();
	}
	function related(entry) {
		const nearby = new Set();
		for (const [type, prefix, field] of [
			["term", "glossary-", "term_keys"],
			["case", "case-", "case_keys"],
			["app", "app-", "app_keys"],
		]) {
			for (const key of entry[field] || [])
				nearby.add(byAnchor.get(prefix + key));
			if (entry.type === type)
				for (const other of entries)
					if (other[field]?.includes(entry.key)) nearby.add(other);
		}
		return [...nearby];
	}
	function practice(entry) {
		return data.practice.filter((station) =>
			station.articles.includes(entry.anchor),
		);
	}
	return { entries, byAnchor, search, related, practice, tagsFor };
}
