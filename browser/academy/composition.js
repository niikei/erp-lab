// Leave preedit keystrokes to the IME. Implicit form submission can follow
// keydown even when an application ignores the composing KeyboardEvent.
function protectComposition() {
	let editing, confirmationForm, cancelDialog;
	document.addEventListener(
		"compositionstart",
		(e) => {
			editing = e.target;
		},
		true,
	);
	document.addEventListener(
		"compositionend",
		(e) => {
			if (editing === e.target) editing = null;
		},
		true,
	);
	document.addEventListener(
		"focusout",
		(e) => {
			if (editing === e.target) editing = null;
		},
		true,
	);
	function release() {
		confirmationForm = null;
		cancelDialog = null;
	}
	document.addEventListener(
		"keydown",
		(e) => {
			release();
			if (e.target !== editing && !e.isComposing && e.keyCode !== 229) return;
			if (e.key === "Enter" || e.key === "Process" || e.keyCode === 229)
				confirmationForm = e.target.form;
			if (e.key === "Escape" || e.key === "Process" || e.keyCode === 229)
				cancelDialog = e.target.closest?.("dialog");
			e.stopPropagation();
		},
		true,
	);
	document.addEventListener(
		"submit",
		(e) => {
			if (e.target !== confirmationForm && e.target !== editing?.form) return;
			e.preventDefault();
			e.stopPropagation();
		},
		true,
	);
	document.addEventListener(
		"cancel",
		(e) => {
			if (e.target !== cancelDialog && e.target !== editing?.closest("dialog"))
				return;
			e.preventDefault();
			e.stopPropagation();
		},
		true,
	);
	document.addEventListener("keyup", release, true);
	document.addEventListener("pointerdown", release, true);
}
protectComposition();
