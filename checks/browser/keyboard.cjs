const assert = require("node:assert/strict");

async function observeKeyboardAudio(context) {
	await context.addInitScript(() => {
		window.notes = [];
		const Context = window.AudioContext || window.webkitAudioContext;
		const gain = Context.prototype.createGain;
		Context.prototype.createGain = function (...args) {
			window.deskContext = this;
			return gain.apply(this, args);
		};
		const pitch = new WeakMap();
		const set = AudioParam.prototype.setValueAtTime;
		AudioParam.prototype.setValueAtTime = function (value, time) {
			pitch.set(this, value);
			return set.call(this, value, time);
		};
		const start = OscillatorNode.prototype.start;
		OscillatorNode.prototype.start = function (...args) {
			window.notes.push(pitch.get(this.frequency) ?? this.frequency.value);
			return start.apply(this, args);
		};
	});
}
const tones = (page) => page.evaluate(() => window.notes.splice(0));

// Chromium exposes native preedit through CDP. Exercise the same real Enter
// between DOM composition events in engines without that input protocol.
async function confirmComposition(field, text) {
	const context = field.page().context();
	await field.focus();
	if (context.browser().browserType().name() === "chromium") {
		const ime = await context.newCDPSession(field.page());
		try {
			await ime.send("Input.imeSetComposition", {
				text,
				selectionStart: text.length,
				selectionEnd: text.length,
			});
			await field.press("Enter");
			await ime.send("Input.insertText", { text });
		} finally {
			await ime.detach();
		}
	} else {
		await field.fill(text);
		await field.dispatchEvent("compositionstart");
		await field.press("Enter");
		await field.dispatchEvent("compositionend");
	}
	assert.equal(await field.inputValue(), text);
}
module.exports = { observeKeyboardAudio, tones, confirmComposition };
