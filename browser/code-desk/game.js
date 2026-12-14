(() => {
	const el = (id) => document.getElementById(id);
	const params = new URLSearchParams(location.search);
	if (params.has("lexicon")) {
		openRootDictionary(params.get("lexicon"));
		return;
	}
	const dialog = el("review-dialog"),
		choices = el("choices"),
		input = el("answer"),
		question = el("question");
	// Each note gives Hz, offset and duration in seconds, gain and optional timbre.
	const cues = {
		start: [
			[330, 0, 0.08, 0.3, "triangle"],
			[495, 0.085, 0.09, 0.3, "triangle"],
			[660, 0.18, 0.16, 0.34],
		],
		question: [
			[392, 0, 0.055, 0.26, "triangle"],
			[587, 0.055, 0.08, 0.25, "triangle"],
		],
		print: [[270, 0, 0.018, 0.09, "triangle"]],
		keyReturn: [[430, 0.028, 0.025, 0.15, "triangle"]],
		erase: [[180, 0.024, 0.055, 0.24, "triangle"]],
		choices: [
			[880, 0, 0.055, 0.23],
			[1175, 0.055, 0.11, 0.22],
		],
		hit: [
			[523, 0, 0.1, 0.38, "triangle"],
			[659, 0.066, 0.12, 0.36],
			[784, 0.135, 0.16, 0.36],
		],
		streak: [
			[523, 0, 0.09, 0.36],
			[659, 0.06, 0.11, 0.36],
			[784, 0.12, 0.12, 0.36],
			[1047, 0.2, 0.24, 0.4],
		],
		miss: [
			[349, 0, 0.11, 0.32, "triangle"],
			[294, 0.105, 0.15, 0.26, "triangle"],
		],
		perfect: [
			[523, 0, 0.12, 0.34],
			[659, 0.085, 0.12, 0.34],
			[784, 0.17, 0.15, 0.34],
			[1047, 0.31, 0.3, 0.38],
			[784, 0.31, 0.26, 0.19],
		],
	};
	const normalize = (value) =>
		value.normalize("NFKC").trim().toUpperCase().replace(/\s+/g, " ");
	function shuffled(items) {
		const result = [...items];
		for (let i = result.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[result[i], result[j]] = [result[j], result[i]];
		}
		return result;
	}
	let deck = [],
		index = 0,
		points = 0,
		correct = 0,
		streak = 0,
		started = false,
		locked = true;
	let readyAt = 0,
		hintTimer,
		revealTimer;
	const history = quizHistory();
	let initialized = false,
		loading = false,
		manualOpen = false,
		reviewOnly = false;
	const stars = (n) => "★".repeat(n) + "☆".repeat(3 - n);
	const range = () =>
		dispatchCards.filter(
			(c) =>
				(!el("tag").value || c.tags.includes(el("tag").value)) &&
				(!el("difficulty").value || c.level === Number(el("difficulty").value)),
		);
	const welcome = el("welcome");
	const welcomeTitle = welcome.querySelector("h2"),
		welcomeIntro = welcome.querySelector("p");
	const defaultTitle = welcomeTitle.textContent,
		defaultIntro = welcomeIntro.textContent;
	const countsText = (r) =>
		"挑戦 " + r.attempts + " 回 ／ 正解 " + r.correct + " 回";
	function summarize() {
		const wordsOnly = [wordPracticeTag, ...wordTasks].includes(el("tag").value);
		welcomeTitle.textContent = wordsOnly ? "ドイツ語の単語" : defaultTitle;
		welcomeIntro.textContent = wordsOnly
			? "一語ずつ意味を覚え、SAP の用語の中で同じ語を見つけます。四択でもタイピングでも答えられます。"
			: defaultIntro;
		const paired = el("tag").value === pairedRecallTag;
		if (el("tag").value === "ACDOCA") {
			welcomeTitle.textContent = "ACDOCA の列";
			welcomeIntro.textContent =
				"元帳明細を開いたつもりで、会社・元帳・勘定・原価センタの列を選びます。";
		} else if (paired) {
			welcomeTitle.textContent = pairedRecallTag;
			welcomeIntro.textContent =
				"同じ英語名と日本語訳から、まずドイツ語名を、次に SAP のコードを答えます。1回につき最大4項目です。";
		} else if (
			[rootDirections["meaning-de"], rootDirections["meaning-code"]].includes(
				el("tag").value,
			)
		) {
			welcomeTitle.textContent = el("tag").value;
			welcomeIntro.textContent =
				"英語名と日本語訳を読んで、タイピングか四択で答えます。";
		}
		el("meaning-game-link").hidden = paired;
		el("word-game-link").hidden = wordsOnly;
		const all = range(),
			weak = all.filter((c) => history.weak(c.id));
		el("weak").disabled = !initialized || loading || !weak.length;
		el("weak").textContent = "苦手な問題だけ解く（" + weak.length + "問）";
		el("range").textContent = all.length + " 問から最大8問を出題";
		el("start").disabled = el("again").disabled =
			!initialized || loading || !all.length;
		if (el("records").open) {
			const attempted = all.filter((c) => history.get(c.id).attempts);
			attempted.sort(
				(a, b) => Number(history.weak(b.id)) - Number(history.weak(a.id)),
			);
			const list = el("attempted");
			list.replaceChildren();
			for (const c of attempted) {
				const li = document.createElement("li");
				li.textContent = [c.context, c.question, countsText(history.get(c.id))]
					.filter(Boolean)
					.join("　");
				list.append(li);
			}
			if (!attempted.length)
				list.textContent = "この範囲にはまだ記録がありません。";
		}
		const rows = dispatchCards.map((c) => history.get(c.id));
		el("lifetime").textContent =
			"通算　" +
			countsText({
				attempts: rows.reduce((s, r) => s + r.attempts, 0),
				correct: rows.reduce((s, r) => s + r.correct, 0),
			}) +
			(history.isPersistent() ? "（このブラウザ）" : "（このページ内）");
	}
	function drawRound(weak) {
		const all = shuffled(range());
		if (weak)
			return all
				.filter((c) => history.weak(c.id))
				.sort((a, b) => {
					const x = history.get(a.id),
						y = history.get(b.id);
					return (
						x.correct / x.attempts - y.correct / y.attempts ||
						y.attempts - x.attempts
					);
				})
				.slice(0, 8);
		all.sort((a, b) => history.get(a.id).attempts - history.get(b.id).attempts);
		const result = [];
		function take(test) {
			const i = all.findIndex(test);
			if (i >= 0) result.push(all.splice(i, 1)[0]);
		}
		if (el("tag").value === pairedRecallTag) {
			const firstSteps = all.filter((c) => c.direction === "meaning-de");
			const secondSteps = new Map(
				all
					.filter((c) => c.direction === "meaning-code")
					.map((c) => [c.rootCode, c]),
			);
			const selected = [];
			for (const kind of ["T-code", "表", "列"]) {
				const i = firstSteps.findIndex(
					(c) => rootsByCode.get(c.rootCode).kind === kind,
				);
				if (i >= 0) selected.push(firstSteps.splice(i, 1)[0]);
			}
			return [...selected, ...firstSteps]
				.slice(0, 4)
				.flatMap((c) => [c, secondSteps.get(c.rootCode)]);
		}
		if (el("tag").value === tableFieldTag) {
			for (const [kind, field] of [
				["English name", false],
				["Table", false],
				["English name", true],
				["Field", true],
			]) {
				take((c) => c.kind === kind && Boolean(c.tableCode) === field);
			}
			return [...result, ...all].slice(0, 8);
		}
		if (el("tag").value === wordPracticeTag) {
			const used = new Set();
			for (let i = 0; i < 8; i++) {
				const fresh = (c) => !used.has(c.word.german);
				const preferred =
					all.find(
						(c) => fresh(c) && c.tags.includes(wordTasks[i % wordTasks.length]),
					) || all.find(fresh);
				if (!preferred) break;
				used.add(preferred.word.german);
				take((c) => c === preferred);
			}
			return result;
		}
		const warmup = all.find(
			(c) => c.kind === "English name" && c.fullCode === "BKPF-BUDAT",
		);
		if (!started && warmup && !history.get(warmup.id).attempts)
			take((c) => c === warmup);
		else take((c) => c.kind === "English name");
		take((c) => c.kind === "English name" && c.desk !== result[0]?.desk);
		for (const kind of shuffled([
			"Field",
			"T-code",
			"Table",
			"判断",
			"用語",
			"Fiori App ID",
			"語源",
			wordPracticeTag,
		]))
			take((c) => c.kind === kind);
		return [...result, ...all].slice(0, 8);
	}
	function showExplanation(c, hit, value) {
		const review = el("review");
		const add = (parent, tag, text) => {
			const node = document.createElement(tag);
			node.textContent = text;
			parent.append(node);
			return node;
		};
		if (!hit) {
			const choice = c.alternatives.find(
				(a) => normalize(a) === normalize(value),
			);
			const meaning = choice && choiceMeaning(c, choice);
			add(
				review,
				"p",
				"今回の回答　" + value + (meaning ? "（" + meaning + "）" : ""),
			);
		}
		const root = rootForCard(c);
		if (
			c.direction === "meaning-de" &&
			deck[index + 1]?.id === "meaning-code/" + c.rootCode
		) {
			add(review, "p", c.explanation);
			review.append(germanPronunciation.wordButton(root.german));
			add(review, "p", "次はこの業務名に対応するコードを答えてください。");
			return;
		}
		if (c.tableCode)
			add(review, "h3", "今回の列").className = "review-section-title";
		if (root) review.append(rootDetail(root, true));
		if (c.word) review.append(wordDetail(c.word));
		const note = memoryFor(c);
		if (note && note.cue !== root?.mnemonic) {
			const aside = add(review, "div", "");
			aside.className = "memory-note";
			add(aside, "strong", note.title || "覚え方");
			germanPronunciation.append(add(aside, "p", ""), note.cue, root?.german);
			if (
				note.source &&
				(note.source !== root?.source ||
					(note.name && note.name !== root?.german))
			) {
				const origin = add(aside, "p", "");
				if (note.name && note.name !== root?.german) {
					origin.append(note.label + "　");
					germanPronunciation.append(origin, note.name);
					origin.append("　");
				}
				const link = add(origin, "a", root ? "覚え方の参考資料" : "SAP の資料");
				link.href = note.source;
				link.target = "_blank";
				link.rel = "noopener";
			}
		}
		if (!c.direction && !c.word && !root?.journalField)
			add(review, "p", c.explanation);
		if (c.tableCode) {
			const table = rootsByCode.get(c.tableCode);
			const panel = add(review, "section", "");
			panel.setAttribute("aria-label", "左側のテーブル");
			add(panel, "h3", "左側のテーブル").className = "review-section-title";
			if (c.tableCode !== "ACDOCA") add(panel, "p", codeNotes[c.tableCode][1]);
			panel.append(rootDetail(table, true));
		}
		const details = document.createElement("details");
		review.append(details);
		add(details, "summary", "問題・用語・用例を読む");
		add(details, "p", [c.context, c.question].filter(Boolean).join("　"));
		if (c.example) add(details, "p", c.example);
		const dl = add(details, "dl", "");
		for (const key of c.termKeys) {
			const t = quizTerms.get(key);
			const label =
				t.english + (t.japanese === t.english ? "" : "（" + t.japanese + "）");
			const title = add(dl, "dt", t.areas ? "" : label);
			if (t.areas) {
				const link = add(title, "a", label);
				link.href =
					document.querySelector("header nav a:last-child").href +
					"#glossary-" +
					t.key;
				link.target = "_blank";
				link.rel = "noopener";
			}
			add(dl, "dd", t.definition_ja);
		}
		if (c.figure) {
			for (const [label, url] of [
				[
					"教科書の構成図を開く",
					"https://niikei.github.io/erp-lab/figures/" + c.figure,
				],
				["公式資料で確かめる", c.source],
			]) {
				const link = add(details, "a", label);
				link.href = url;
				link.target = "_blank";
				link.rel = "noopener";
			}
		}
		if (c.article) {
			const link = add(details, "a", "英日辞典で詳しく読む");
			link.href =
				document.querySelector("header nav a:last-child").href +
				"#" +
				c.article;
			link.target = "_blank";
			link.rel = "noopener";
		}
	}
	function archiveExplanation() {
		const c = deck[index];
		const li = document.createElement("li");
		const label = document.createElement("strong");
		label.textContent =
			(el("feedback").dataset.result === "hit" ? "✓ " : "要復習　") + c.answer;
		const stats = document.createElement("span");
		stats.textContent =
			stars(c.level) + "　" + el("question-stats").textContent;
		const review = el("review");
		const details = review.querySelector("details");
		if (details) details.open = false;
		li.append(label, stats, ...review.childNodes);
		el("empty").hidden = true;
		el("log").prepend(li);
	}
	function displayChoices(announce = true) {
		clearTimeout(hintTimer);
		const mode = document.querySelector("input[name=delay]:checked").value;
		const remaining = readyAt - performance.now() + 2000;
		const wasHidden = choices.hidden;
		choices.hidden =
			locked ||
			mode === "never" ||
			(mode === "manual" && !manualOpen) ||
			(mode === "delay" && remaining > 0);
		if (announce && wasHidden && !choices.hidden) playDeskSound(cues.choices);
		el("reveal-choices").hidden = locked || mode !== "manual" || manualOpen;
		if (
			!locked &&
			mode === "delay" &&
			Number.isFinite(remaining) &&
			remaining > 0
		)
			hintTimer = setTimeout(displayChoices, Math.ceil(remaining));
	}
	function focusAnswer() {
		if (matchMedia("(pointer:fine)").matches)
			input.focus({ preventScroll: true });
	}
	function ask(announce) {
		reviewScroll = 0;
		const c = deck[index];
		locked = false;
		manualOpen = false;
		const promptAudio = el("spoken-prompt");
		promptAudio.replaceChildren();
		if (c.wordTask === "read")
			promptAudio.append(germanPronunciation.wordButton(c.word.german));
		el("form").querySelector("label").textContent =
			c.wordTask === "read"
				? "英語名または日本語訳を入力"
				: c.word
					? "ドイツ語を入力"
					: "タイピングで回答";
		const hint = el("root-hint");
		hint.hidden = !rootForCard(c);
		hint.textContent =
			c.direction === "meaning-code"
				? "ドイツ語ヒント"
				: c.direction === "meaning-de"
					? "綴りのヒント"
					: c.direction
						? "意味のヒント"
						: "ドイツ語ヒント";
		hint.setAttribute("aria-expanded", "false");
		el("root-clue").hidden = true;
		el("root-clue").replaceChildren();
		el("answer-controls").hidden = false;
		el("open-review").hidden = true;
		el("question-stats").textContent = countsText(history.get(c.id));
		el("position").textContent = "第 " + (index + 1) + " 問 ／ " + deck.length;
		el("topic").textContent = [
			stars(c.level),
			...new Set([c.desk, c.kind, ...c.tags, c.context]),
		]
			.filter(Boolean)
			.join("　/　");
		question.dataset.card = c.id;
		question.setAttribute("aria-label", c.question);
		const visible = document.createElement("span");
		visible.setAttribute("aria-hidden", "true");
		question.replaceChildren(visible);
		choices.hidden = true;
		input.value = "";
		if (announce) playDeskSound(index === 0 ? cues.start : cues.question);
		readyAt = Infinity;
		let count = matchMedia("(prefers-reduced-motion: reduce)").matches
			? c.question.length
			: 0;
		function reveal() {
			count += 3;
			visible.textContent = c.question.slice(0, count);
			if (count < c.question.length) {
				if (count % 12 === 0 && !input.value) playDeskSound(cues.print);
				revealTimer = setTimeout(reveal, 35);
			} else {
				readyAt = performance.now();
				displayChoices(false);
			}
		}
		reveal();
		input.disabled = false;
		el("form").querySelector("button").disabled = false;
		el("feedback").textContent = "";
		delete el("feedback").dataset.result;
		choices.replaceChildren();
		for (const value of shuffled([
			c.answer,
			...shuffled(c.alternatives).slice(0, 3),
		])) {
			const button = document.createElement("button");
			button.type = "button";
			button.textContent = value;
			button.onclick = () => answer(value);
			choices.append(button);
		}
		displayChoices(false);
		focusAnswer();
	}
	async function answer(value) {
		if (locked || !normalize(value)) return;
		locked = true;
		clearTimeout(revealTimer);
		clearTimeout(hintTimer);
		question.firstChild.textContent = deck[index].question;
		const c = deck[index];
		const hit = [c.answer, ...(c.aliases || [])].some(
			(a) => normalize(a) === normalize(value),
		);
		const elapsed = Math.max(0, performance.now() - readyAt);
		const earned = hit ? 100 + Math.max(0, 50 - Math.floor(elapsed / 120)) : 0;
		correct += Number(hit);
		points += earned;
		el("score").textContent = points + " pts";
		el("progress").value = index + 1;
		input.disabled = true;
		el("form").querySelector("button").disabled = true;
		for (const button of choices.children) button.disabled = true;
		el("reveal-choices").hidden = true;
		streak = hit ? streak + 1 : 0;
		const immediatePerfect =
			!el("read-first").checked && correct === deck.length;
		if (!immediatePerfect) {
			const success = streak % 3 === 0 ? cues.streak : cues.hit;
			playDeskSound(hit ? success : cues.miss);
		}
		const row = await history.record(c.id, hit);
		el("answer-controls").hidden = true;
		showExplanation(c, hit, value);
		summarize();
		el("question-stats").textContent = countsText(row);
		el("feedback").textContent =
			(hit ? "✓ 正解　" : "不正解　正解は ") +
			c.answer +
			(hit ? "　+" + earned : "");
		el("feedback").dataset.result = hit ? "hit" : "miss";
		updateSwipeHint();
		el("swipe-destination").textContent =
			index + 1 === deck.length ? "結果へ" : "次へ";
		el("swipe-position").textContent =
			index + 1 === deck.length ? "完了" : index + 2 + " / " + deck.length;
		el("next").textContent =
			index + 1 === deck.length ? "結果を見る　↵" : "次の問題へ　↵";
		if (el("read-first").checked) {
			el("open-review").hidden = false;
			openReview();
		} else advance();
	}
	let reviewScroll = 0;
	function openReview() {
		germanPronunciation.stop();
		dialog.showModal();
		dialog.querySelector(".review-body").scrollTop = reviewScroll;
		el("next").focus({ preventScroll: true });
	}
	function advance() {
		if (!locked || el("round").hidden || !el("feedback").dataset.result) return;
		germanPronunciation.stop();
		if (dialog.open) {
			clearMotion();
			dialog.close();
		}
		archiveExplanation();
		el("open-review").hidden = true;
		index++;
		if (index < deck.length) {
			ask(el("read-first").checked);
			question.scrollIntoView({ block: "nearest" });
			return;
		}
		el("round").hidden = true;
		el("end").hidden = false;
		el("settings").hidden = false;
		el("position").textContent = reviewOnly ? "苦手復習 完了" : "当番完了";
		el("total").textContent = correct + " ／ " + deck.length + " 問正解";
		el("summary").textContent =
			"獲得 " + points + " pts。各問の解説は当番記録から読み返せます。";
		if (correct === deck.length) playDeskSound(cues.perfect);
		else if (el("read-first").checked) playDeskSound("complete");
		el("again").focus();
	}
	async function start(weak) {
		if (!initialized || loading || !el("round").hidden) return;
		loading = true;
		el("weak").disabled = el("start").disabled = el("again").disabled = true;
		await history.refresh();
		loading = false;
		summarize();
		deck = drawRound(weak);
		if (!deck.length) return;
		reviewOnly = weak;
		el("settings").hidden = true;
		el("progress").max = deck.length;
		started = true;
		index = points = correct = streak = 0;
		el("progress").value = 0;
		el("score").textContent = "0 pts";
		germanPronunciation.stop();
		el("log").replaceChildren();
		el("empty").hidden = false;
		el("welcome").hidden = el("end").hidden = true;
		el("round").hidden = false;
		ask(true);
	}
	const modes = Array.from(document.querySelectorAll("input[name=delay]"));
	input.addEventListener("input", (event) => {
		if (locked || event.isComposing) return;
		if (event.inputType === "insertText") playDeskSound(cues.keyReturn);
		else if (event.inputType?.startsWith("delete")) playDeskSound(cues.erase);
	});
	el("answer-controls").addEventListener(
		"click",
		(event) => {
			if (event.detail && event.target.closest("#choices button, #form button"))
				playDeskSound("enter");
		},
		true,
	);
	for (const radio of modes) radio.addEventListener("change", displayChoices);
	document.addEventListener("keydown", (event) => {
		if (
			dialog.open ||
			event.key !== "F2" ||
			event.ctrlKey ||
			event.altKey ||
			event.metaKey ||
			event.isComposing ||
			event.repeat
		)
			return;
		event.preventDefault();
		modes[(modes.findIndex((r) => r.checked) + 1) % modes.length].checked =
			true;
		displayChoices();
	});
	el("form").addEventListener("submit", (e) => {
		e.preventDefault();
		answer(input.value);
	});
	el("root-hint").onclick = () => {
		if (locked) return;
		const card = deck[index];
		const root = rootForCard(card);
		const clue = el("root-clue");
		clue.hidden = !clue.hidden;
		el("root-hint").setAttribute("aria-expanded", String(!clue.hidden));
		germanPronunciation.stop();
		if (clue.hidden) return;
		clue.replaceChildren();
		if (!card.direction?.endsWith("-de"))
			clue.append(germanPronunciation.wordButton(root.german));
		if (card.direction === "meaning-de")
			clue.append(
				"先頭は " +
					root.german[0] +
					"、" +
					root.german.split(" ").length +
					" 語。",
			);
		else if (card.direction)
			clue.append("　" + root.exampleEn + "　" + root.exampleJa);
	};
	el("reveal-choices").onclick = () => {
		manualOpen = true;
		displayChoices();
		focusAnswer();
	};
	el("open-review").onclick = openReview;
	const sheet = dialog.querySelector(".review-sheet");
	const grip = el("lower-review");
	const body = dialog.querySelector(".review-body");
	function lowerReview(preserveScroll) {
		clearMotion();
		reviewScroll = preserveScroll ? body.scrollTop : 0;
		germanPronunciation.stop();
		dialog.close();
		el("open-review").focus();
	}
	dialog.addEventListener("cancel", (event) => {
		event.preventDefault();
		lowerReview(false);
	});
	let drag,
		settling,
		suppressTap = false;
	const swipeLabel = el("swipe-label");
	function updateSwipeHint(action) {
		const last = index + 1 === deck.length;
		const text =
			action === "down"
				? "離すと問題に戻る"
				: action === "left"
					? last
						? "離すと結果へ"
						: "離すと次へ"
					: last
						? "← 左スワイプで結果へ"
						: "← 左スワイプで次へ";
		if (swipeLabel.textContent !== text) swipeLabel.textContent = text;
		swipeLabel.toggleAttribute("data-ready", Boolean(action));
	}
	function clearMotion() {
		drag = undefined;
		settling?.cancel();
		settling = undefined;
		sheet.style.removeProperty("transform");
		delete dialog.dataset.swipe;
		dialog.removeAttribute("data-ready");
		dialog.style.removeProperty("--swipe-progress");
		updateSwipeHint();
	}
	function releaseAction(dx, dy) {
		if (drag.axis === "down" && dy >= 56 && dy > Math.abs(dx) * 1.4)
			return "down";
		if (
			drag.axis === "left" &&
			-dx >= 64 &&
			-dx > Math.abs(dy) * 1.4 &&
			!window.getSelection()?.toString()
		)
			return "left";
	}
	function settleDrag(action) {
		if (!drag) return;
		drag = undefined;
		const from = sheet.style.transform;
		function finish() {
			clearMotion();
			if (action === "down") lowerReview(true);
			if (action === "left") {
				advance();
				if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
					(el("round").hidden ? el("end") : el("round")).animate(
						[
							{ transform: "translateX(24px)", opacity: 0.65 },
							{ transform: "none", opacity: 1 },
						],
						{ duration: 190, easing: "ease-out" },
					);
			}
		}
		if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) {
			finish();
			return;
		}
		const to =
			action === "left"
				? "translateX(-105%)"
				: action === "down"
					? "translateY(105%)"
					: "translate(0, 0)";
		settling = sheet.animate([{ transform: from }, { transform: to }], {
			duration: action ? 170 : 145,
			easing: "ease-out",
			fill: "forwards",
		});
		settling.onfinish = finish;
	}
	// The header remains a single keyboard/tap control. A drag starting on any
	// control belongs to the sheet once its direction has been established.
	grip.onclick = () => lowerReview(true);
	dialog.addEventListener(
		"click",
		(event) => {
			if (suppressTap && event.detail !== 0) {
				event.preventDefault();
				event.stopImmediatePropagation();
			}
		},
		true,
	);
	function beginDrag(id, x, y, target) {
		suppressTap = false;
		if (
			settling ||
			!sheet.contains(target) ||
			!matchMedia("(max-width: 660px)").matches
		)
			return;
		drag = {
			id,
			x,
			y,
			canLower: !body.contains(target) || body.scrollTop <= 1,
		};
	}
	function moveDrag(id, x, y, event) {
		if (drag?.id !== id) return;
		const dx = x - drag.x,
			dy = y - drag.y;
		if (!drag.axis) {
			if (!dx && !dy) return;
			if (window.getSelection()?.toString()) {
				drag = undefined;
				return;
			}
			if (drag.canLower && dy > Math.abs(dx) * 1.15) drag.axis = "down";
			else if (-dx > Math.abs(dy) * 1.15) drag.axis = "left";
			else if (Math.max(Math.abs(dx), Math.abs(dy)) > 4) {
				drag = undefined;
				return;
			} else return;
			dialog.dataset.swipe = drag.axis;
		}
		if (event.cancelable) event.preventDefault();
		if (Math.max(Math.abs(dx), Math.abs(dy)) > 6) suppressTap = true;
		sheet.style.transform =
			drag.axis === "down"
				? "translateY(" + Math.max(0, dy) + "px)"
				: "translateX(" + Math.min(0, dx) + "px)";
		if (drag.axis === "left")
			dialog.style.setProperty(
				"--swipe-progress",
				String(Math.min(1, Math.max(0, -dx / 64))),
			);
		const action = releaseAction(dx, dy);
		dialog.toggleAttribute("data-ready", Boolean(action));
		updateSwipeHint(action);
	}
	function endDrag(id, x, y) {
		if (drag?.id === id) settleDrag(releaseAction(x - drag.x, y - drag.y));
	}
	// Claim a downward pull only when it starts at the top. Otherwise the
	// browser keeps native vertical scrolling, including momentum and pinch zoom.
	sheet.addEventListener(
		"touchstart",
		(event) => {
			if (event.touches.length !== 1) {
				settleDrag();
				return;
			}
			const t = event.touches[0];
			beginDrag(t.identifier, t.clientX, t.clientY, event.target);
		},
		{ passive: true },
	);
	sheet.addEventListener(
		"touchmove",
		(event) => {
			if (event.touches.length !== 1) return;
			const t = event.touches[0];
			moveDrag(t.identifier, t.clientX, t.clientY, event);
		},
		{ passive: false },
	);
	sheet.addEventListener(
		"touchend",
		(event) => {
			for (const t of event.changedTouches)
				endDrag(t.identifier, t.clientX, t.clientY);
		},
		{ passive: true },
	);
	sheet.addEventListener("touchcancel", () => settleDrag(), { passive: true });
	sheet.addEventListener("pointerdown", (event) => {
		if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0)
			return;
		if (event.pointerType === "mouse" && !grip.contains(event.target)) return;
		beginDrag(event.pointerId, event.clientX, event.clientY, event.target);
		if (drag) event.target.setPointerCapture(event.pointerId);
	});
	sheet.addEventListener("pointermove", (event) => {
		if (event.pointerType !== "touch")
			moveDrag(event.pointerId, event.clientX, event.clientY, event);
	});
	sheet.addEventListener("pointerup", (event) => {
		if (event.pointerType !== "touch")
			endDrag(event.pointerId, event.clientX, event.clientY);
	});
	sheet.addEventListener("lostpointercapture", (event) => {
		if (event.pointerType !== "touch" && drag?.id === event.pointerId)
			settleDrag();
	});
	dialog.addEventListener("close", () => {
		if (!dialog.open) clearMotion();
	});
	el("next").onclick = advance;
	el("next").onkeydown = (event) => {
		if (event.repeat && (event.key === "Enter" || event.key === " "))
			event.preventDefault();
	};
	for (const tag of [...new Set(dispatchCards.flatMap((c) => c.tags))].sort()) {
		el("tag").add(new Option(tag, tag));
	}
	if (Object.hasOwn(rootDirections, params.get("practice")))
		el("tag").value = rootDirections[params.get("practice")];
	if (params.get("practice") === "meaning") el("tag").value = pairedRecallTag;
	if (params.get("practice") === "table-field") el("tag").value = tableFieldTag;
	if (params.get("practice") === "acdoca") el("tag").value = "ACDOCA";
	if (params.get("practice") === "words") el("tag").value = wordPracticeTag;
	el("start").onclick = el("again").onclick = () => start(false);
	el("weak").onclick = () => start(true);
	el("tag").onchange = el("difficulty").onchange = summarize;
	el("records").ontoggle = summarize;
	window.addEventListener("focus", async () => {
		if (initialized && !loading && el("round").hidden) {
			await history.refresh();
			summarize();
		}
	});
	history.open().then(() => {
		initialized = true;
		summarize();
	});
})();
