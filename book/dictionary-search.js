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
		return { entry, titles, aliases, text };
	});
	function search(input, type = "all") {
		const query = fold(input);
		const buckets = [[], [], [], [], []];
		for (const { entry, titles, aliases, text } of indexed) {
			if (type !== "all" && entry.type !== type) continue;
			if (!query || titles.includes(query)) buckets[0].push(entry);
			else if (aliases.includes(query)) buckets[1].push(entry);
			else if (titles.some((t) => t.includes(query))) buckets[2].push(entry);
			else if (aliases.some((t) => t.includes(query))) buckets[3].push(entry);
			else if (text.includes(query)) buckets[4].push(entry);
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
	return { entries, byAnchor, search, related, practice };
}
