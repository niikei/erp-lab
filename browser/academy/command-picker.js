// Keep codes only for the lifetime of this tab. Parameters can contain references.
const recentCommands = [];
function rememberCommand(code) {
	if (code === "MENU") return;
	const previous = recentCommands.indexOf(code);
	if (previous >= 0) recentCommands.splice(previous, 1);
	recentCommands.unshift(code);
	if (recentCommands.length > 6) recentCommands.pop();
}

// Only executable entries belong in the picker. The dictionary also describes
// SAP apps the lab does not implement, so enrich the command registry by key.
function initCommandPicker() {
	const input = $("company-code"),
		toggle = $("command-toggle"),
		popup = $("command-picker"),
		list = $("command-options");
	const apps = new Map(
		book.dictionary.apps.map((a) => [a.key.toUpperCase(), a]),
	);
	const labCodes = new Set([
		"BANK",
		"POOL",
		"COMPANY",
		"POST",
		"REPORT",
		"SELECT",
		"EXPORT",
		"MENU",
	]);
	const terms = {
		BANK: ["bank-reconciliation"],
		POOL: ["cash-pooling"],
		FB01: ["journal-entry"],
		FB03: ["journal-entry"],
		FF_5: ["bank-statement"],
		SE16H: ["universal-journal"],
	};
	const names = {
		FB01: ["post document"],
		FB03: ["display document", "journal entry"],
		SE16H: ["table browser", "BKPF", "ACDOCA"],
		SM37: ["background job", "ジョブ監視"],
		SU53: ["authorization", "権限エラー"],
		SU56: ["user authorization buffer", "利用者バッファ"],
		MR11: ["入庫", "請求", "GR/IR 整備"],
		MR11SHOW: ["整備伝票", "整備伝票の取消"],
		ZFI_AUTH: ["会社別活動", "QAS", "権限検算"],
		ST22: ["ABAP runtime error"],
	};
	const fold = (value) => value.normalize("NFKC").toLowerCase().trim();
	const registry = { ...companyFunctions, ...operations };
	const catalog = [...new Set([...menuCodes, ...Object.keys(registry)])].map(
		(code) => {
			const [label] = registry[code],
				app = apps.get(code);
			const kind =
				app && /^[FW]\d{4}[A-Z]?$/.test(code)
					? "Fiori アプリ"
					: labCodes.has(code) || Object.hasOwn(operations, code)
						? "教材コマンド"
						: "T-code";
			const related = [
				...(app?.term_keys || []),
				...(terms[code] || []),
			].flatMap((key) => {
				const t = vocabulary.get(key);
				return t ? [t.english, t.japanese, t.reading, ...t.aliases] : [];
			});
			const title = app ? app.japanese : label;
			const exactNames = [label, title, app?.english, ...(names[code] || [])]
				.filter(Boolean)
				.map(fold);
			return {
				code,
				title,
				kind,
				exactNames,
				search: fold([code, kind, ...exactNames, ...related].join(" ")),
				english: app?.english,
			};
		},
	);
	const known = new Set(catalog.map((entry) => fold(entry.code)));
	input.dataset.term = "transaction-code";
	const glossary = element("p", "");
	glossary.append(
		termLink("T-code", "transaction-code"),
		" ／ ",
		termLink("Fiori アプリID", "fiori-app-id"),
	);
	$("company-list").before(glossary);
	let active = -1,
		composing = false;
	function close() {
		popup.hidden = true;
		active = -1;
		input.removeAttribute("aria-activedescendant");
		input.setAttribute("aria-expanded", "false");
		toggle.setAttribute("aria-expanded", "false");
	}
	function show(explicit = false) {
		const query = fold(input.value).replace(/^\/n/, ""),
			words = query.split(/\s+/);
		const matches = catalog.filter((item) =>
			words.every((word) => item.search.includes(word)),
		);
		// After a complete code, the user can type transaction arguments verbatim.
		if (!explicit && (!query || (!matches.length && known.has(words[0])))) {
			close();
			return;
		}
		const recent = new Map(recentCommands.map((code, index) => [code, index]));
		if (query) {
			const rank = (item) =>
				fold(item.code) === query
					? 0
					: fold(item.code).startsWith(query)
						? 1
						: fold(item.title).includes(query)
							? 2
							: 3;
			matches.sort((a, b) => rank(a) - rank(b));
		} else
			matches.sort(
				(a, b) =>
					(recent.get(a.code.toUpperCase()) ?? recent.size) -
					(recent.get(b.code.toUpperCase()) ?? recent.size),
			);
		active = -1;
		input.removeAttribute("aria-activedescendant");
		list.replaceChildren();
		for (const item of matches) {
			const row = element("li", "");
			row.id = "command-option-" + item.code;
			row.dataset.code = item.code;
			row.setAttribute("role", "option");
			row.setAttribute("aria-selected", "false");
			const title = element("span", item.title);
			if (item.english) title.append(element("small", item.english));
			const recentLabel =
				!query && recent.has(item.code.toUpperCase()) ? "最近 · " : "";
			row.append(
				element("b", item.code),
				title,
				element("small", recentLabel + item.kind),
			);
			list.append(row);
		}
		$("command-count").textContent = matches.length
			? matches.length + " 件　↑ ↓ で選択、Enter で開く"
			: "該当する取引はありません。";
		popup.hidden = false;
		list.scrollTop = 0;
		input.setAttribute("aria-expanded", "true");
		toggle.setAttribute("aria-expanded", "true");
	}
	function highlight(next) {
		if (!list.children.length) return;
		list.children[active]?.setAttribute("aria-selected", "false");
		active = Math.min(list.children.length - 1, Math.max(0, next));
		const row = list.children[active];
		row.setAttribute("aria-selected", "true");
		input.setAttribute("aria-activedescendant", row.id);
		row.scrollIntoView({ block: "nearest" });
	}
	function choose(row) {
		const code = row.dataset.code;
		close();
		input.focus();
		runCompany(code);
	}
	input.addEventListener("compositionstart", () => {
		composing = true;
		close();
	});
	input.addEventListener("compositionend", () => {
		composing = false;
		show();
	});
	input.oninput = (e) => {
		if (!composing && !e.isComposing) show();
	};
	input.onkeydown = (e) => {
		if (composing || e.isComposing || e.keyCode === 229) {
			e.stopPropagation();
			return;
		}
		if (e.key === "F4") {
			e.preventDefault();
			if (popup.hidden) show(true);
			else close();
		} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			if (popup.hidden) show(true);
			highlight(
				e.key === "ArrowDown"
					? active + 1
					: active < 0
						? list.children.length - 1
						: active - 1,
			);
		} else if (e.key === "Escape" && !popup.hidden) {
			e.preventDefault();
			e.stopPropagation();
			close();
		} else if (e.key === "Enter" && !popup.hidden && active >= 0) {
			e.preventDefault();
			choose(list.children[active]);
		}
	};
	toggle.onclick = () => {
		const opening = popup.hidden;
		input.focus();
		if (opening) show(true);
		else close();
	};
	list.addEventListener("mousedown", (e) => e.preventDefault());
	list.onclick = (e) => {
		const row = e.target.closest("[role=option]");
		if (row) choose(row);
	};
	const field = input.closest(".command-field");
	field.addEventListener("focusout", (e) => {
		if (!field.contains(e.relatedTarget)) close();
	});
	document.addEventListener("pointerdown", (e) => {
		if (!popup.hidden && !field.contains(e.target)) close();
	});
	$("company-command").onsubmit = (e) => {
		e.preventDefault();
		if (composing) return;
		if (!popup.hidden && active >= 0) return choose(list.children[active]);
		const first = fold(input.value).split(/\s+/, 1)[0].replace(/^\/n/, "");
		if (
			!popup.hidden &&
			list.children.length &&
			!known.has(first) &&
			first !== "help" &&
			first !== "?"
		) {
			const exact = catalog.filter((item) =>
				item.exactNames.includes(fold(input.value)),
			);
			if (exact.length === 1)
				choose(document.getElementById("command-option-" + exact[0].code));
			else if (list.children.length === 1) choose(list.firstElementChild);
			else {
				input.focus();
				highlight(0);
			}
			return;
		}
		close();
		runCompany(input.value);
	};
}
