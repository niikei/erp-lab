// Each preview reads one dated pair of ledgers. No payment or journal event is written.
async function companyCashProposal(asOf, terms) {
	const { books, requests } = await cashForecastSnapshot(["L001", "H001"]);
	const plant = companyLedger("L001", books.L001 || []);
	try {
		const header = companyLedger("H001", books.H001 || []);
		try {
			const proposal = readCashProposal(plant, header, asOf, terms);
			const signed = BigInt(proposal.signed_jpy);
			if (signed !== 0n) {
				const sender = signed > 0n ? "L001" : "H001";
				const scope = {
					asOf,
					until: forecastEnd(asOf),
					reserve: signed > 0n ? terms.target : "0",
					scope: sender,
					view: "FORECAST",
					from: asOf.slice(0, 7) + "-01",
				};
				const forecast = readCashForecast(
					signed > 0n ? plant : header,
					scope,
					requests,
				);
				proposal.forecast = {
					scope,
					ceiling: forecast.ceiling,
					amount: (signed > 0n ? signed : -signed).toString(),
				};
			}
			return proposal;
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
const defaultPoolTerms = {
	direction: "both",
	target: "20000",
	minimum: "0",
	maximum: "0",
};
function poolTermFields(initial) {
	const fields = element("div", "");
	fields.className = "proposal-fields";
	const direction = element("select", "");
	for (const [value, label] of [
		["both", "双方向"],
		["up", "子から親のみ"],
		["down", "親から子のみ"],
	])
		direction.add(new Option(label, value));
	direction.value = initial.direction;
	function field(caption, input, key) {
		fields.append(glossaryField(caption, input, key));
		return input;
	}
	field("契約の振替方向", direction, "physical-cash-pooling");
	function amount(label, initial, key) {
		const input = element("input", "");
		input.inputMode = "numeric";
		input.value = initial;
		input.maxLength = 19;
		return field(label, input, key);
	}
	const targetBalance = amount(
			"子口座の目標残高（円）",
			initial.target,
			"target-balance",
		),
		minimum = amount("一回の下限（円）", initial.minimum),
		maximum = amount("一回の上限（円）", initial.maximum);
	return {
		fields,
		values: () => ({
			direction: direction.value,
			target: targetBalance.value.trim().normalize("NFKC"),
			minimum: minimum.value.trim().normalize("NFKC") || "0",
			maximum: maximum.value.trim().normalize("NFKC") || "0",
		}),
	};
}
function showCashProposal(target, asOf, read, agreement) {
	const initial = agreement || defaultPoolTerms;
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
	if (agreement !== undefined) {
		section.append(
			element(
				"p",
				agreement
					? "適用条件　" +
							agreement.ref +
							"　変更 " +
							agreement.rev +
							"　" +
							agreement.from +
							" ～ " +
							(agreement.to || "期限なし")
					: "基準日に有効な登録がありません。任意条件で試算できます。",
			),
		);

		addButton(section, "契約台帳を開く", () => runCompany("F3266A " + asOf));
		addButton(section, "基準日の登録条件を再読込", () =>
			runCompany("F3265 " + asOf),
		);
	}
	const form = element("form", "");
	const editor = poolTermFields(initial);
	const button = element("button", "振替案を計算　↵");
	button.type = "submit";
	form.append(
		editor.fields,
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
	target.invalidateProposal = (message) =>
		invalidate(
			message || "会社帳簿が更新されました。基準日の残高で再計算してください。",
		);
	async function preview() {
		const current = ++revision;
		try {
			const terms = editor.values();
			const p = await read(asOf, terms);

			if (current === revision && section.isConnected) {
				drawCashProposal(output, p);
				if (agreement !== undefined) {
					const matched =
						agreement &&
						terms.direction === agreement.direction &&
						["target", "minimum", "maximum"].every(
							(k) => BigInt(terms[k]) === BigInt(agreement[k]),
						);
					output.prepend(
						element(
							"p",
							matched
								? "登録条件を適用　" +
										agreement.ref +
										" ／ 変更 " +
										agreement.rev
								: "仮条件による試算",
						),
					);
					if (p.forecast) {
						const { scope, ceiling, amount } = p.forecast;
						const excess = BigInt(amount) - BigInt(ceiling);
						const note = element(
							"p",
							scope.scope +
								" の " +
								scope.until +
								" までの送金上限は " +
								displayYen(BigInt(ceiling)) +
								"。" +
								(excess > 0n
									? "今回の案はこれを " + displayYen(excess) + " 上回ります。"
									: "今回の案はこの範囲に収まります。") +
								"留保額 " +
								displayYen(BigInt(scope.reserve)) +
								"、将来の入金を見込まない条件です。",
						);
						note.className = "cash-proposal-forecast";
						output.append(note);
						addButton(output, "送金上限の根拠を開く（F2332）", () =>
							runCompany("F2332 " + cashArgs(scope)),
						);
					}
					if (p.signed_jpy !== "0") {
						addButton(output, "この案から手入力の支払依頼を作成（F0691）", () =>
							runCompany("F0691", false, {
								plan: p,
								contract: matched ? agreement.ref : null,
								revision: matched ? agreement.rev : null,
							}),
						);
					}
				}
			}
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
