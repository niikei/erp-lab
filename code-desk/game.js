(() => {
	const el = (id) => document.getElementById(id);
	const choices = el("choices"),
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
		nextTimer,
		revealTimer;
	function drawRound() {
		const names = shuffled(
			dispatchCards.filter((c) => c.kind === "English name"),
		);
		const first = started
			? names[0]
			: names.find((c) => c.fullCode === "BKPF-BUDAT");
		const second = names.find((c) => c.desk !== first.desk);
		const codes = shuffled(
			dispatchCards.filter(
				(c) =>
					c.kind === "Field" &&
					c.fullCode !== first.fullCode &&
					c.fullCode !== second.fullCode,
			),
		);
		const one = (predicate) => shuffled(dispatchCards.filter(predicate))[0];
		const rest = [
			codes[0],
			codes.find((c) => c.desk !== codes[0].desk),
			one((c) => c.kind === "T-code" && c.desk === "BASIS"),
			one((c) => c.kind === "T-code" && c.desk !== "BASIS"),
			one((c) => c.kind === "Table"),
			one((c) => c.kind === "判断"),
		];
		return [first, second, ...shuffled(rest)];
	}
	function displayChoices() {
		clearTimeout(hintTimer);
		const mode = document.querySelector("input[name=delay]:checked").value;
		const remaining = readyAt - performance.now() + 2000;
		choices.hidden =
			locked || mode === "never" || (mode === "delay" && remaining > 0);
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
		el("position").textContent = "第 " + (index + 1) + " 問 ／ " + deck.length;
		el("topic").textContent = [c.desk, c.kind, c.context]
			.filter(Boolean)
			.join("　/　");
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
	function answer(value) {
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
		const label = hit ? "✓ 正解　+" + earned : "正解は " + c.answer;
		el("feedback").textContent = hit ? label + "　" + c.answer : label;
		el("feedback").dataset.result = hit ? "hit" : "miss";
		if (hit) playDeskSound("matched");
		const row = document.createElement("li"),
			title = document.createElement("strong"),
			detail = document.createElement("span");
		title.textContent = (hit ? "✓ " : "要復習　") + c.answer;
		detail.textContent = c.explanation;
		row.append(title, detail);
		el("empty").hidden = true;
		el("log").prepend(row);
		nextTimer = setTimeout(
			() => {
				index++;
				if (index < deck.length) ask();
				else {
					el("round").hidden = true;
					el("end").hidden = false;
					el("position").textContent = "当番完了";
					el("total").textContent = correct + " ／ " + deck.length + " 問正解";
					el("summary").textContent =
						"獲得 " + points + " pts。回答した項目は当番記録で読み返せます。";
					playDeskSound("complete");
					el("again").focus({ preventScroll: true });
				}
			},
			hit ? 1100 : 2200,
		);
	}
	function start() {
		clearTimeout(nextTimer);
		deck = drawRound();
		started = true;
		index = points = correct = 0;
		el("progress").value = 0;
		el("score").textContent = "0 pts";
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
	el("start").onclick = el("again").onclick = start;
})();
