// Each preview reads one dated pair of ledgers. No payment or journal event is written.
async function companyCashProposal(asOf, terms) {
	const books = companyStore
		? await accessCompanyBooks(["L001", "H001"])
		: temporaryEvents;
	const plant = companyLedger("L001", books.L001 || []);
	try {
		const header = companyLedger("H001", books.H001 || []);
		try {
			return readCashProposal(plant, header, asOf, terms);
		} finally {
			header.free();
		}
	} finally {
		plant.free();
	}
}
function readCashProposal(plant, header, asOf, terms) {
	return JSON.parse(
		plant.pool_plan(
			header,
			asOf,
			terms.direction,
			terms.target,
			terms.minimum,
			terms.maximum,
		),
	);
}
function drawCashProposal(output, p) {
	const signed = BigInt(p.signed_jpy);
	const heading =
		signed > 0n
			? p.plant.company + " から " + p.header.company + " へ"
			: signed < 0n
				? p.header.company + " から " + p.plant.company + " へ"
				: "振替なし";
	const result = element(
		"h4",
		heading + "　" + displayYen(signed < 0n ? -signed : signed),
	);
	result.dataset.signed = p.signed_jpy;
	const reasons = {
		"at-target": "子口座はすでに目標残高です。",
		direction: "この方向の振替は契約で認められていません。",
		"no-funds": "送金元の帳簿に振替可能な預金がありません。",
		"below-minimum": "振替可能額が一回の下限に届きません。",
		"available-funds":
			"当座貸越を使わない条件で、送金元の預金残高までを振り替える案です。",
		maximum: "目標との差が一回の上限を超えたため、上限額を使いました。",
		target: "この振替額で子口座が目標残高に達します。",
	};
	output.replaceChildren(result, element("p", reasons[p.reason]));
	drawGrid(
		{
			columns: ["口座", "帳簿残高", "振替後の見込"],
			rows: [
				[
					p.plant.company + " 子",
					displayYen(p.plant.before),
					displayYen(p.plant.after),
				],
				[
					p.header.company + " 親",
					displayYen(p.header.before),
					displayYen(p.header.after),
				],
			],
		},
		output,
	);
	const gap = BigInt(p.gap_after_jpy);
	output.append(
		element(
			"p",
			gap > 0n
				? "子口座に目標を上回る " + displayYen(gap) + " が残ります。"
				: gap < 0n
					? "子口座は目標まで " + displayYen(-gap) + " 不足します。"
					: "子口座と目標との差額　0円",
		),
	);
}
function showCashProposal(target, asOf, read) {
	const section = element("section", "");
	section.className = "cash-proposal";
	section.append(
		element("h3", "資金振替案"),
		element(
			"p",
			asOf +
				"　L001・H001 ／ JPY。勘定1000の帳簿残高から、一回の振替を当座貸越なしで試算します。",
		),
	);
	const definition = element("p", "");
	definition.append(termLink("目標残高", "target-balance"), "と契約条件");
	section.append(definition);
	const form = element("form", "");
	const fields = element("div", "");
	fields.className = "proposal-fields";
	const direction = element("select", "");
	for (const [value, label] of [
		["both", "双方向"],
		["up", "子から親のみ"],
		["down", "親から子のみ"],
	])
		direction.add(new Option(label, value));
	function field(caption, input) {
		const label = element("label", caption);
		label.append(input);
		fields.append(label);
		return input;
	}
	field("契約の振替方向", direction);
	function amount(label, initial) {
		const input = element("input", "");
		input.inputMode = "numeric";
		input.value = initial;
		input.maxLength = 19;
		return field(label, input);
	}
	const targetBalance = amount("子口座の目標残高（円）", "20000"),
		minimum = amount("一回の下限（円）", "0"),
		maximum = amount("一回の上限（円）", "0");
	const button = element("button", "振替案を計算　↵");
	button.type = "submit";
	form.append(
		fields,
		element(
			"p",
			"上下限の0は制限なし。試算で会社帳簿と銀行残高は変わりません。",
		),
		button,
	);
	const output = element("div", "");
	output.className = "proposal-result";
	output.setAttribute("aria-live", "polite");
	section.append(form, output);
	target.replaceChildren(section);
	let revision = 0;
	function invalidate(message) {
		revision++;
		output.replaceChildren(element("p", message));
	}
	form.oninput = () =>
		invalidate("条件を変更しました。振替案を再計算してください。");
	target.invalidateProposal = () =>
		invalidate("会社帳簿が更新されました。基準日の残高で再計算してください。");
	async function preview() {
		const current = ++revision;
		try {
			const p = await read(asOf, {
				direction: direction.value,
				target: targetBalance.value.trim().normalize("NFKC"),
				minimum: minimum.value.trim().normalize("NFKC") || "0",
				maximum: maximum.value.trim().normalize("NFKC") || "0",
			});
			if (current === revision && section.isConnected)
				drawCashProposal(output, p);
		} catch (e) {
			if (current === revision)
				output.replaceChildren(element("p", e.message || String(e)));
		}
	}
	form.onsubmit = (e) => {
		e.preventDefault();
		preview();
	};
	preview();
}
