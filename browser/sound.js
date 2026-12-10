// Short, locally synthesized key and receipt sounds. Audio starts on interaction.
function deskSound() {
	const setting = "erp-lab-desk-audio";
	const defaults = { enabled: true, volume: 35 };
	let persist = localRecordsAllowed;
	function stored() {
		if (!persist) return;
		try {
			const raw = localStorage.getItem(setting);
			if (raw === null) return { ...defaults };
			const value = JSON.parse(raw);
			if (
				value &&
				typeof value.enabled === "boolean" &&
				Number.isFinite(value.volume)
			)
				return {
					enabled: value.enabled,
					volume: Math.max(0, Math.min(100, value.volume)),
				};
		} catch {}
	}
	let prefs = stored() || { ...defaults };
	let audio,
		out,
		noise,
		lastKey = -Infinity;
	const toggle = document.getElementById("sound-toggle"),
		slider = document.getElementById("sound-volume");
	function settings() {
		toggle.setAttribute("aria-pressed", String(prefs.enabled));
		toggle.textContent = prefs.enabled ? "操作音 オン" : "操作音 オフ";
		slider.value = String(prefs.volume);
		slider.setAttribute("aria-valuetext", prefs.volume + "%");
		document.getElementById("sound-level").textContent = prefs.volume + "%";
		if (out)
			out.gain.setTargetAtTime(
				prefs.enabled ? 0.25 * (prefs.volume / 100) ** 1.4 : 0,
				audio.currentTime,
				0.006,
			);
	}
	function save(change) {
		prefs = { ...(stored() || prefs), ...change };
		settings();
		try {
			if (persist) localStorage.setItem(setting, JSON.stringify(prefs));
		} catch {
			persist = false;
		}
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
		// Games can supply a short score using the same volume and mute controls.
		if (Array.isArray(kind)) {
			for (const [pitch, offset, length, strength, wave] of kind)
				pluck(pitch, t + offset, length, strength, wave);
			return;
		}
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
		const pitches = {
			posted: [440, 659],
			matched: [523, 659, 784],
			cleared: [523, 659, 784],
			handover: [392, 523, 659],
			complete: [523, 659, 784, 1046],
		}[kind] || [659];
		pitches.forEach((pitch, i) => pluck(pitch, t + 0.046 * i, 0.135, 0.22));
	}
	toggle.addEventListener("click", () => {
		save({ enabled: !prefs.enabled });
		unlock();
		sound("confirmed");
	});
	slider.addEventListener("input", () => {
		save({ volume: Number(slider.value) });
		unlock();
	});
	slider.addEventListener("change", () => sound("confirmed"));
	if (localRecordsAllowed)
		window.addEventListener("storage", (event) => {
			if (event.key !== setting && event.key !== null) return;
			const latest = stored();
			if (!latest) return;
			prefs = latest;
			settings();
		});
	document.addEventListener("pointerdown", unlock, { passive: true });
	// Touch browsers may grant audio playback only at the end of the gesture.
	document.addEventListener("pointerup", unlock, { passive: true });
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
	});
	// input also covers soft keyboards and committed composition on mobile.
	document.addEventListener("input", (e) => {
		if (
			!(e.target instanceof HTMLTextAreaElement) &&
			!(
				e.target instanceof HTMLInputElement &&
				["text", "search"].includes(e.target.type)
			)
		)
			return;
		if (!e.isComposing && /^(insert|delete)/.test(e.inputType || ""))
			sound("key");
	});
	settings();
	toggle.disabled = false;
	slider.disabled = false;
	return sound;
}
const playDeskSound = deskSound();
function receiptEffect(kind, seal = document.getElementById("receipt-seal")) {
	seal.textContent = {
		posted: "転記済",
		recorded: "記録済",
		cancelled: "取消済",
		cleared: "消込済",
		reset: "消込解除",
		matched: "照合済",
		handover: "引継済",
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
