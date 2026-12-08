// Short, locally synthesized key and receipt sounds. Audio starts on interaction.
function deskSound() {
	const setting = "erp-lab-desk-audio";
	let prefs = { enabled: true, volume: 35 };
	try {
		const old =
			localRecordsAllowed && JSON.parse(localStorage.getItem(setting));
		if (
			old &&
			typeof old.enabled === "boolean" &&
			Number.isFinite(old.volume)
		) {
			prefs = {
				enabled: old.enabled,
				volume: Math.max(0, Math.min(100, old.volume)),
			};
		}
	} catch {}
	let audio,
		out,
		noise,
		lastKey = -Infinity;
	const toggle = document.getElementById("sound-toggle"),
		slider = document.getElementById("sound-volume");
	function settings() {
		toggle.setAttribute("aria-pressed", String(prefs.enabled));
		toggle.textContent = prefs.enabled ? "打鍵音 オン" : "打鍵音 オフ";
		slider.value = String(prefs.volume);
		if (out)
			out.gain.setTargetAtTime(
				prefs.enabled ? 0.25 * (prefs.volume / 100) ** 1.4 : 0,
				audio.currentTime,
				0.006,
			);
	}
	function save() {
		settings();
		try {
			if (localRecordsAllowed)
				localStorage.setItem(setting, JSON.stringify(prefs));
		} catch {}
	}
	function unlock() {
		if (!prefs.enabled || !prefs.volume || document.hidden) return;
		try {
			if (!audio) {
				const Context = window.AudioContext || window.webkitAudioContext;
				if (!Context) return;
				audio = new Context();
				out = audio.createGain();
				out.connect(audio.destination);
				out.gain.value = 0.25 * (prefs.volume / 100) ** 1.4;
				noise = audio.createBuffer(
					1,
					Math.ceil(audio.sampleRate * 0.052),
					audio.sampleRate,
				);
				const data = noise.getChannelData(0);
				for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
			}
			if (audio.state === "suspended") audio.resume().catch(() => {});
		} catch {
			/* Browsers that disallow sound still accept every command. */
		}
	}
	function pluck(freq, at, len, power, wave = "sine") {
		const voice = audio.createOscillator(),
			env = audio.createGain();
		voice.type = wave;
		voice.frequency.setValueAtTime(freq, at);
		voice.frequency.exponentialRampToValueAtTime(freq * 0.965, at + len);
		env.gain.setValueAtTime(0.0001, at);
		env.gain.exponentialRampToValueAtTime(power, at + 0.004);
		env.gain.exponentialRampToValueAtTime(0.0001, at + len);
		voice.connect(env);
		env.connect(out);
		voice.onended = () => {
			voice.disconnect();
			env.disconnect();
		};
		voice.start(at);
		voice.stop(at + len + 0.003);
	}
	function sound(kind) {
		if (
			!prefs.enabled ||
			!prefs.volume ||
			!out ||
			!noise ||
			audio.state !== "running" ||
			document.hidden
		)
			return;
		const t = audio.currentTime;
		if (kind === "key" || kind === "enter") {
			if (kind === "key" && t - lastKey < 0.028) return;
			lastKey = t;
			const enter = kind === "enter";
			const click = audio.createBufferSource(),
				filter = audio.createBiquadFilter(),
				env = audio.createGain();
			click.buffer = noise;
			filter.type = "bandpass";
			filter.frequency.value = enter ? 1070 : 1650 + Math.random() * 450;
			filter.Q.value = 0.8;
			env.gain.setValueAtTime(0.0001, t);
			env.gain.exponentialRampToValueAtTime(enter ? 0.7 : 0.44, t + 0.002);
			env.gain.exponentialRampToValueAtTime(
				0.0001,
				t + (enter ? 0.048 : 0.027),
			);
			click.connect(filter);
			filter.connect(env);
			env.connect(out);
			click.onended = () => {
				click.disconnect();
				filter.disconnect();
				env.disconnect();
			};
			click.start(t);
			pluck(
				enter ? 128 : 225,
				t,
				enter ? 0.082 : 0.032,
				enter ? 0.4 : 0.17,
				"triangle",
			);
			return;
		}
		const pitches =
			kind === "posted"
				? [440, 659]
				: kind === "matched"
					? [523, 659, 784]
					: kind === "complete"
						? [523, 659, 784, 1046]
						: [659];
		pitches.forEach((pitch, i) => pluck(pitch, t + 0.046 * i, 0.135, 0.22));
	}
	toggle.addEventListener("click", () => {
		prefs.enabled = !prefs.enabled;
		save();
		unlock();
		sound("confirmed");
	});
	slider.addEventListener("input", () => {
		prefs.volume = Number(slider.value);
		save();
		unlock();
	});
	slider.addEventListener("change", () => sound("confirmed"));
	document.addEventListener("pointerdown", unlock, { passive: true });
	document.addEventListener("keydown", (e) => {
		if (
			e.ctrlKey ||
			e.metaKey ||
			e.altKey ||
			e.isComposing ||
			e.keyCode === 229
		)
			return;
		unlock();
		if (
			e.key === "Enter" &&
			!e.repeat &&
			e.target !== toggle &&
			e.target !== slider
		)
			sound("enter");
		else if (e.key === "Backspace" && e.target.id === "cmd") sound("key");
	});
	// input also covers soft keyboards and committed composition on mobile.
	document.addEventListener("input", (e) => {
		if (!(e.target instanceof HTMLInputElement) || e.target.type !== "text")
			return;
		if (!e.isComposing && (e.inputType || "").startsWith("insert"))
			sound("key");
	});
	settings();
	return sound;
}
const playDeskSound = deskSound();
function receiptEffect(kind, seal = document.getElementById("receipt-seal")) {
	seal.textContent = {
		posted: "転記済",
		matched: "照合済",
		confirmed: "確認済",
		complete: "当番修了",
		simulated: "試算済",
	}[kind];
	seal.hidden = false;
	if (
		!matchMedia("(prefers-reduced-motion: reduce)").matches &&
		typeof seal.animate === "function"
	) {
		seal.getAnimations().forEach((a) => a.cancel());
		seal.animate(
			[
				{ transform: "scale(1.12) rotate(-5deg)", opacity: 0.25 },
				{ transform: "scale(0.97) rotate(-3deg)", opacity: 1, offset: 0.64 },
				{ transform: "scale(1) rotate(-3deg)", opacity: 1 },
			],
			{ duration: 220, easing: "ease-out" },
		);
	}
	playDeskSound(kind);
}
