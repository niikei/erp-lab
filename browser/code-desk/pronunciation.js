// The reading edition embeds these clips. The source edition uses local MP3s.
const germanPronunciation = (() => {
	const player = document.getElementById("german-player");
	const clips = new Map(
		Array.from(
			document.getElementById("german-clips").content.querySelectorAll("a"),
			(link) => [link.textContent, link.getAttribute("href")],
		),
	);
	// Match complete words, including multiword historical names.
	const names = [...clips.keys()].sort((a, b) => b.length - a.length);
	const terms = new RegExp(
		"(?<![\\p{L}])(" + names.join("|") + ")(?![\\p{L}])",
		"gu",
	);
	let activeButton;
	function clearState() {
		delete activeButton?.dataset.playing;
		activeButton = undefined;
	}
	function stop() {
		player.pause();
		clearState();
	}
	function play(button, word) {
		stop();
		activeButton = button;
		button.dataset.playing = "true";
		const status = button.parentElement.querySelector(".pronunciation-error");
		if (status) status.remove();
		player.src = clips.get(word);
		player.play().catch((error) => {
			if (activeButton !== button || error.name === "AbortError") return;
			clearState();
			const message = document.createElement("small");
			message.className = "pronunciation-error";
			message.setAttribute("role", "status");
			message.textContent =
				"音声を再生できませんでした。もう一度タップしてください。";
			button.after(message);
		});
	}
	function append(parent, text) {
		for (const part of text.split(terms)) {
			if (!clips.has(part)) {
				parent.append(part);
				continue;
			}
			const button = document.createElement("button");
			button.type = "button";
			button.className = "pronunciation";
			button.setAttribute("aria-label", part + " のドイツ語の発音を聞く");
			const word = document.createElement("span");
			word.lang = "de";
			word.textContent = part;
			button.append(word);
			button.onclick = () => play(button, part);
			parent.append(button);
		}
	}
	player.addEventListener("ended", clearState);
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) stop();
	});
	return { append, stop };
})();
