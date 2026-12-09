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
const fieldDictionary = createDictionaryIndex(book.dictionary);
const fieldSources = new Map(
	book.dictionary.sources.map((source) => [source.id, source]),
);
const articleTrail = [];
function fieldKey(entry) {
	return entry.type === "term" ? entry.key : entry.anchor;
}
function fieldArticle(key) {
	return (
		fieldDictionary.byAnchor.get("glossary-" + key) ||
		fieldDictionary.byAnchor.get(key)
	);
}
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
	["ワークプロセス", "work-process"],
	["アプリケーションジョブ", "application-job"],
	["インスタンス", "application-server-instance"],
	["出金仮勘定", "outgoing-bank-clearing-account"],
	["スプール依頼", "spool-request"],
	["出力依頼", "output-request"],
	["ホストスプーラ", "host-spooler"],
	["移送依頼", "transport-request"],
	["移送タスク", "transport-task"],
	["移送キュー", "import-queue"],
	["移送リターンコード", "transport-return-code"],
	["資金繰り予測", "liquidity-forecast"],
	["確度区分", "certainty-level"],
	["決済途上の資金", "cash-in-transit"],
	["選択バリアント", "selection-variant"],
	["開始条件", "job-start-condition"],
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
function dialogueBody(d, includeTitle = true) {
	const body = element("div", "");
	body.className = "term-conversation";
	for (const m of d.system_messages) {
		const source = fieldSources.get(m.source);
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
	body.append(element("h5", "教材の英日会話"));
	if (includeTitle) body.append(title);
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
function renderDefinition(panel, t) {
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
		d.term_keys.includes(t.key),
	);
	if (related.length)
		panel.append(element("h4", "現場での使い方（教材の英日会話）"));
	for (const d of related) {
		const details = element("details", "");
		details.append(element("summary", d.japanese), dialogueBody(d));
		panel.append(details);
	}
}

function textbookArticlePage(entry) {
	const page = book.dictionary.pages[entry.anchor];
	const reading = element("details", "");
	reading.className = "term-reading";
	reading.append(element("summary", "教科書 " + page + " 頁を読む"));
	reading.ontoggle = () => {
		if (!reading.open || reading.querySelector("pre")) return;
		const lines = book.pages[page - 1].split("\n");
		const pre = element("pre", "");
		const index = lines.findIndex((line) => {
			const start = line.trim().replace(/\s+/g, " ");
			if (entry.type === "term")
				return start.startsWith(entry.english + " " + entry.japanese);
			if (entry.type === "app")
				return start.startsWith(entry.key.toUpperCase() + " " + entry.english);
			return entry.type === "dialogue" && start === entry.english;
		});
		if (index < 0) pre.textContent = lines.join("\n");
		else {
			if (index) pre.append(lines.slice(0, index).join("\n") + "\n");
			pre.append(element("mark", lines[index]));
			if (index + 1 < lines.length)
				pre.append("\n" + lines.slice(index + 1).join("\n"));
		}
		const pdf = element("a", "PDF 原版 " + page + " 頁 ↗");
		pdf.href = referenceUrl + "pdf/erp-lab.pdf#page=" + page;
		pdf.target = "_blank";
		pdf.rel = "noopener";
		reading.append(pdf, pre);
	};
	return reading;
}

function renderTerm(key) {
	const panel = $("term-content"),
		entry = fieldArticle(key);
	panel.replaceChildren();
	panel.dataset.article = entry?.anchor || "";
	if (!entry) {
		panel.append(element("p", "一致する項目がありません。"));
		return;
	}
	if (articleTrail.length) {
		const back = element("button", "前の項目に戻る");
		back.type = "button";
		back.onclick = () => {
			const previous = articleTrail.pop();
			$("term-finder").open = previous.finder;
			renderTerm(previous.key);
			const related = $("term-content").querySelector(".term-related");
			if (related) {
				related.open = true;
				Array.from(related.querySelectorAll("a"))
					.find((a) => a.dataset.destination === entry.anchor)
					?.focus({ preventScroll: true });
			}
			$("term-dialog").scrollTop = previous.scroll;
		};
		panel.append(back);
	}
	if (entry.type === "term") renderDefinition(panel, entry);
	else {
		const title = element("h3", entry.english);
		title.lang = "en";
		panel.append(title, element("p", entry.japanese || entry.symptom_ja));
		if (entry.type === "dialogue") panel.append(dialogueBody(entry, false));
		if (entry.type === "case") {
			const evidence = element("ul", "");
			for (const item of entry.evidence_ja)
				evidence.append(element("li", item));
			panel.append(
				element("h4", "確認する証憑"),
				evidence,
				element("h4", "判断の分岐"),
				element("p", entry.decision_ja),
			);
		}
		if (entry.type === "app")
			panel.append(
				element("p", entry.key.toUpperCase() + "　" + entry.area),
				element("h4", "実機で確かめること"),
				element("p", entry.evidence_ja),
				element("h4", "演習帳簿で調べる"),
				element("p", entry.lab_ja),
			);
	}
	const related = fieldDictionary
		.related(entry)
		.filter((e) => entry.type !== "term" || e.type !== "dialogue");
	if (related.length) {
		const box = element("details", "");
		box.className = "term-related";
		box.append(element("summary", "関連する項目　" + related.length + "件"));
		for (const other of related) {
			const name =
				(other.type === "app" ? other.key.toUpperCase() + "　" : "") +
				(other.japanese || other.symptom_ja);
			const link = element("a", name);
			link.href = referenceUrl + "#" + other.anchor;
			link.target = "_blank";
			link.rel = "noopener";
			link.dataset.destination = other.anchor;
			link.onclick = (e) => {
				if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
				e.preventDefault();
				articleTrail.push({
					key,
					finder: $("term-finder").open,
					scroll: $("term-dialog").scrollTop,
				});
				$("term-finder").open = false;
				renderTerm(fieldKey(other));
				panel.querySelector("button").focus();
			};
			box.append(link);
		}
		panel.append(box);
	}
	const lessons = fieldDictionary.practice(entry);
	if (lessons.length) {
		const practice = element("details", "");
		practice.append(element("summary", "この項目を演習する"));
		for (const lesson of lessons) {
			const url = new URL(location.href);
			url.search = "";
			url.hash = "";
			url.searchParams.set("station", lesson.station);
			const link = element("a", lesson.title + " ↗");
			link.href = url.href;
			link.target = "_blank";
			link.rel = "noopener";
			practice.append(link);
		}
		panel.append(practice);
	}
	const evidence = element("details", "");
	evidence.append(element("summary", "典拠"));
	for (const id of entry.sources) {
		const source = fieldSources.get(id),
			link = element("a", source.publisher + " · " + source.title);
		link.href = source.url;
		link.target = "_blank";
		link.rel = "noopener";
		evidence.append(link);
	}
	const more = element("a", "辞典全体でこの項目を開く ↗");
	more.href = referenceUrl + "#" + entry.anchor;
	more.target = "_blank";
	more.rel = "noopener";
	panel.append(textbookArticlePage(entry), evidence, more);
}
function searchTerms(selected) {
	articleTrail.length = 0;
	const needle = $("term-query").value.trim(),
		list = $("term-results");
	const matches = fieldDictionary.search(needle);
	const labels = { case: "症状", dialogue: "会話", app: "アプリ" };
	list.replaceChildren(
		...matches.map((entry) => {
			const prefix =
				entry.type === "app"
					? entry.key.toUpperCase() + "　"
					: labels[entry.type]
						? labels[entry.type] + " · "
						: "";
			return new Option(
				prefix + entry.english + "　" + (entry.japanese || entry.symptom_ja),
				fieldKey(entry),
			);
		}),
	);
	list.size = Math.max(2, Math.min(4, matches.length));
	list.disabled = !matches.length;
	if (matches.length) {
		if (selected || needle) list.value = selected || fieldKey(matches[0]);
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
			e.keyCode !== 229 &&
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
	$("term-results").onchange = () => {
		articleTrail.length = 0;
		renderTerm($("term-results").value);
	};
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
		let key = e.target.dataset?.term;
		if (e.target.id === "company-code") {
			const [code] = e.target.value
				.normalize("NFKC")
				.trim()
				.toLowerCase()
				.replace(/^\/n/, "")
				.split(/\s+/);
			if (code === "f.13") key = "automatic-clearing";
			if (code === "f.01") key = "financial-statement-version";
			if (fieldDictionary.byAnchor.has("app-" + code)) key = "app-" + code;
		}
		openGlossary(key, e.target);
	});
}
