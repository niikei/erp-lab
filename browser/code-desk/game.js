(() => {
	const el = (id) => document.getElementById(id);
	const dialog = el("review-dialog"),
		choices = el("choices"),
		input = el("answer"),
		question = el("question");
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
	const countsText = (r) =>
		"挑戦 " + r.attempts + " 回 ／ 正解 " + r.correct + " 回";
	function summarize() {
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
		const note = memoryFor(c);
		if (note) {
			const aside = add(review, "div", "");
			aside.className = "memory-note";
			add(aside, "strong", note.title || "覚え方");
			germanPronunciation.append(add(aside, "p", ""), note.cue);
			if (note.source) {
				const origin = add(aside, "p", "");
				if (note.name) {
					origin.append(note.label + "　");
					germanPronunciation.append(origin, note.name);
					origin.append("　");
				}
				const link = add(origin, "a", "SAP の資料");
				link.href = note.source;
				link.target = "_blank";
				link.rel = "noopener";
			}
		}
		add(review, "p", c.explanation);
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
					"https://niikei.github.io/erp-lab/figures/sap-hybrid-landscape.svg",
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
		review.querySelector("details").open = false;
		li.append(label, stats, ...review.childNodes);
		el("empty").hidden = true;
		el("log").prepend(li);
	}
	function displayChoices() {
		clearTimeout(hintTimer);
		const mode = document.querySelector("input[name=delay]:checked").value;
		const remaining = readyAt - performance.now() + 2000;
		choices.hidden =
			locked ||
			mode === "never" ||
			(mode === "manual" && !manualOpen) ||
			(mode === "delay" && remaining > 0);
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
	function ask() {
		const c = deck[index];
		locked = false;
		manualOpen = false;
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
		readyAt = Infinity;
		let count = matchMedia("(prefers-reduced-motion: reduce)").matches
			? c.question.length
			: 0;
		function reveal() {
			count += 3;
			visible.textContent = c.question.slice(0, count);
			if (count < c.question.length) revealTimer = setTimeout(reveal, 35);
			else {
				readyAt = performance.now();
				displayChoices();
			}
		}
		reveal();
		input.value = "";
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
		displayChoices();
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
		if (hit) playDeskSound("matched");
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
		el("next").textContent =
			index + 1 === deck.length ? "結果を見る　↵" : "次の問題へ　↵";
		if (el("read-first").checked) {
			el("open-review").hidden = false;
			openReview();
		} else advance();
	}
	function openReview() {
		germanPronunciation.stop();
		dialog.showModal();
		dialog.querySelector(".review-body").scrollTop = 0;
		el("next").focus({ preventScroll: true });
	}
	function advance() {
		if (!locked || el("round").hidden || !el("feedback").dataset.result) return;
		germanPronunciation.stop();
		if (dialog.open) dialog.close();
		archiveExplanation();
		el("open-review").hidden = true;
		index++;
		if (index < deck.length) {
			ask();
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
		playDeskSound("complete");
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
		index = points = correct = 0;
		el("progress").value = 0;
		el("score").textContent = "0 pts";
		germanPronunciation.stop();
		el("log").replaceChildren();
		el("empty").hidden = false;
		el("welcome").hidden = el("end").hidden = true;
		el("round").hidden = false;
		ask();
	}
	const modes = Array.from(document.querySelectorAll("input[name=delay]"));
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
	el("reveal-choices").onclick = () => {
		manualOpen = true;
		displayChoices();
		focusAnswer();
	};
	el("open-review").onclick = openReview;
	dialog.addEventListener("cancel", (event) => {
		event.preventDefault();
		germanPronunciation.stop();
		dialog.close();
		el("open-review").focus();
	});
	el("next").onclick = advance;
	el("next").onkeydown = (event) => {
		if (event.repeat && (event.key === "Enter" || event.key === " "))
			event.preventDefault();
	};
	for (const tag of [...new Set(dispatchCards.flatMap((c) => c.tags))].sort()) {
		el("tag").add(new Option(tag, tag));
	}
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
