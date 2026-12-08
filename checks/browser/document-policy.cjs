const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

// Keep violations across reloads and across pages in the same test context.
async function observePolicy(context) {
	const violations = [];
	await context.exposeBinding("recordPolicyViolation", (_, value) =>
		violations.push(value),
	);
	await context.addInitScript(() =>
		document.addEventListener("securitypolicyviolation", (e) => {
			// Firefox tries the origin's default favicon even when there is no icon
			// in the page. The policy intentionally blocks that browser request.
			if (
				e.effectiveDirective === "img-src" &&
				e.blockedURI === location.origin + "/favicon.ico" &&
				!document.querySelector('img,link[rel~="icon"]')
			)
				return;
			window.recordPolicyViolation([
				location.pathname,
				e.effectiveDirective,
				e.blockedURI,
			]);
		}),
	);
	return violations;
}

async function checkDocumentPolicy(page, nightDesk) {
	const { policy, scripts, styles, sourcesBeforePolicy } = await page.evaluate(
		() => {
			const meta = document.head.querySelector(
				'meta[http-equiv="Content-Security-Policy"]',
			);
			return {
				policy: meta?.content,
				scripts: Array.from(document.scripts, (s) => s.textContent),
				styles: Array.from(
					document.querySelectorAll("style"),
					(s) => s.textContent,
				),
				sourcesBeforePolicy: Array.from(
					document.head.querySelectorAll("link,script,style"),
				).some(
					(element) =>
						meta &&
						meta.compareDocumentPosition(element) &
							Node.DOCUMENT_POSITION_PRECEDING,
				),
			};
		},
	);
	assert.ok(
		policy,
		"expected a content security policy on the published document",
	);
	assert.equal(sourcesBeforePolicy, false);
	const directives = Object.fromEntries(
		policy.split(";").map((d) => {
			const [key, ...sources] = d.trim().split(/\s+/);
			return [key, sources];
		}),
	);
	for (const key of ["default-src", "base-uri", "form-action", "object-src"]) {
		assert.deepEqual(directives[key], ["'none'"], key);
	}
	if (nightDesk) {
		const hash = (s) =>
			"'sha256-" + createHash("sha256").update(s).digest("base64") + "'";
		assert.equal(scripts.length, 1);
		assert.equal(styles.length, 1);
		assert.deepEqual(directives["script-src"], scripts.map(hash));
		assert.deepEqual(directives["style-src"], styles.map(hash));
		assert.deepEqual(directives["connect-src"], ["'none'"]);
	} else {
		for (const key of [
			"script-src",
			"style-src",
			"connect-src",
			"worker-src",
		]) {
			assert.deepEqual(directives[key], ["'self'"], key);
		}
	}
}

module.exports = { observePolicy, checkDocumentPolicy };
