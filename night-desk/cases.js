// Each file is an independent enquiry in the same company code and fiscal year.
function makeShift(seed) {
	let state = seed;
	function pick(n) {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return Math.floor((state / 4294967296) * n);
	}
	const yen = (n) => n.toLocaleString("ja-JP") + " 円";
	function doc(code, key, heading, headers, rows, foot = "") {
		return { code, key, heading, headers, rows, foot };
	}
	function choice(text, reason = "") {
		return { text, reason };
	}
	function shuffle(list) {
		for (let i = list.length - 1; i > 0; i--) {
			const j = pick(i + 1);
			[list[i], list[j]] = [list[j], list[i]];
		}
		return list;
	}
	const ao = String(100010 + pick(80)),
		rim = String(200020 + pick(70)),
		po = String(4500000100 + pick(800)),
		expense = "610400",
		grir = "191100";
	const inv = String(1800000100 + pick(200)),
		other = String(+inv + 1),
		incoming = String(1400000100 + pick(300)),
		amount = 1000 * (32 + pick(58));
	const advice = pick(3),
		tied = advice === 0 ? inv : other;
	const ar = {
		time: "21:10",
		desk: "売掛担当 ／ 三浦",
		title: "摘要のない入金",
		term: ["payment-advice", "payment advice", "支払通知"],
		message:
			"銀行に入金が一件。得意先の同額請求が二枚あります。どちらに充てますか？",
		context:
			"得意先 " +
			ao +
			"（青葉商会）。依頼メールに送金通知の照会結果が添付されています。",
		files: [
			doc(
				"FBL5N",
				ao,
				"青葉商会　／　2026-07-31現在の未消込明細",
				["伝票番号", "種別", "金額"],
				[
					[inv, "請求", yen(amount)],
					[other, "請求", yen(amount)],
					[incoming, "入金", yen(-amount)],
				],
				"借方を正、貸方を負で表示。",
			),
			doc(
				"MAIL",
				"",
				"三浦から転送　／　送金通知",
				["入金伝票", "通知内容"],
				[
					[
						incoming,
						advice === 2
							? "請求番号の記載なし。内訳は翌営業日に回答予定。"
							: "送金人指定の対象請求番号　" + tied,
					],
				],
			),
		],
		choices: [
			choice(
				"送金通知が指定した請求に充当する。",
				advice === 2 ? "送金通知には請求番号がありません。" : "",
			),
			choice(
				"入金を未消込のまま残し、得意先に内訳を確認する。",
				advice === 2 ? "" : "送金通知に得意先が指定した請求番号があります。",
			),
			choice(
				"二枚の請求に半額ずつ充当する。",
				"半額ずつとする指示は届いていません。",
			),
		],
		proof:
			advice === 2
				? "照会メールに記す入金伝票番号"
				: "返答に記す対象請求の伝票番号",
		answer: advice === 2 ? incoming : tied,
		note:
			advice === 2
				? "同額という条件だけでは二枚の請求が候補に残ります。"
				: "同額でも、送金人が指定した請求番号で相手を特定できます。",
		app: "F0711",
		appName: "Manage Customer Line Items",
	};
	const apdoc = String(1900000200 + pick(500)),
		apamount = (55 + pick(79)) * 1000,
		hold = pick(2) === 0;
	const ap = {
		time: "23:20",
		desk: "買掛担当 ／ 宮田",
		title: "支払案から消えた請求",
		term: ["payment-proposal", "payment proposal", "支払提案"],
		message:
			"車輪の仕入先から支払日の照会です。今夜の支払案にこの請求が載らない理由を調べてください。",
		context:
			"仕入先 " +
			rim +
			"（輪工業）。2026-07-31付の支払案 N0731 と請求伝票を照合してください。",
		files: [
			doc(
				"FBL1N",
				rim,
				"輪工業　／　2026-07-31現在の未消込明細",
				["請求伝票", "金額", "支払期日", "支払保留"],
				[
					[
						apdoc,
						yen(apamount),
						hold ? "2026-07-28" : "2026-08-15",
						hold ? "A" : "—",
					],
				],
			),
			doc(
				"F110",
				"N0731",
				"支払案の照会　／　実行日 2026-07-31",
				["照会項目", "案の記録"],
				[
					["支払案 ID", "N0731"],
					["対象", "会社 L001 ・ 仕入先 " + rim],
					[
						"基準",
						"早期割引なし。次回支払日 2026-08-01 より前に期日の来る明細を選定。",
					],
					[
						"今回の請求",
						hold ? "支払保留により支払対象外" : "今回の期日選定の対象外",
					],
					["実行状況", "支払案まで作成。支払実行前。"],
				],
			),
			doc(
				"FB03",
				apdoc,
				"仕入先請求　／　伝票ヘッダと明細",
				["項目", "値"],
				[
					[
						"伝票テキスト（購買からの連絡）",
						hold ? "検収署名待ち" : "検収済み",
					],
					["請求総額", yen(apamount)],
					["支払条件から求めた期日", hold ? "2026-07-28" : "2026-08-15"],
				],
			),
		],
		choices: [
			choice(
				"検収の署名を購買へ依頼し、保留解除の条件を確認する。",
				hold ? "" : "この明細に支払保留はありません。",
			),
			choice(
				"今回の選定期日を伝え、支払期日を含む次の案を確認する。",
				hold ? "請求はすでに期日を過ぎ、支払保留が付いています。" : "",
			),
			choice("支払済みと回答する。", "基準日時点で未消込の明細です。"),
		],
		proof: "照会を引き継ぐ請求総額（円）",
		answer: String(apamount),
		note: hold
			? "期日到来済みでも、支払保留とその根拠を確認してから処理を進めます。"
			: "未消込と支払遅延は別の条件です。今回の選定期日に照らして読みます。",
		app: "F0712",
		appName: "Manage Supplier Line Items",
	};
	const qty = 8 + pick(10),
		unit = (2 + pick(7)) * 1000,
		delta = 1 + pick(3),
		excess = pick(2) === 0;
	const ir = excess ? qty - delta : qty,
		gr = excess ? qty : qty - delta,
		net = (gr - ir) * unit;
	const mm = {
		time: "01:40",
		desk: "工場経理 ／ 伊藤",
		title: "仮勘定に残った金額",
		term: [
			"gr-ir-clearing-account",
			"GR/IR clearing account",
			"入庫・請求仮勘定",
		],
		message:
			"入庫・請求書受領仮勘定に残高があります。この発注のどの数量が食い違いましたか？",
		context:
			"発注 " +
			po +
			"、明細10、品目リム、GR/IR 勘定 " +
			grir +
			"。7月末時点で、税・単価差・返品はありません。",
		files: [
			doc(
				"ME23N",
				po,
				"発注履歴　／　明細10",
				["種別", "数量", "単価"],
				[
					["発注", qty, yen(unit)],
					["入庫（GR）", gr, yen(unit)],
					["請求書受領（IR）", ir, yen(unit)],
				],
			),
			doc(
				"FBL3N",
				grir,
				"GR/IR 明細　／　対象発注 " + po,
				["転記", "借方", "貸方"],
				[
					["入庫", "—", yen(gr * unit)],
					["請求書受領", yen(ir * unit), "—"],
				],
			),
		],
		choices: [
			choice(
				"入庫が先行。仕入先へ残りの請求の到着予定を照会する。",
				excess ? "" : "請求数量が入庫数量を上回っています。",
			),
			choice(
				"請求が先行。倉庫へ残りの入庫と記帳状況を照会する。",
				excess ? "入庫数量が請求数量を上回っています。" : "",
			),
			choice(
				"工場の価格差異として全額を振り替える。",
				"単価は一致しています。数量と基準日を見直してください。",
			),
		],
		proof: "回答に記す GR/IR 残高の絶対額（円）",
		answer: String(Math.abs(net)),
		note:
			"入庫で GR/IR を貸記し、請求で借記します。差は " +
			delta +
			" 個、残高は" +
			(excess ? "貸方 " : "借方 ") +
			yen(Math.abs(net)) +
			"です。",
		app: "F3302",
		appName: "Reconcile GR/IR Accounts",
	};
	const first = String(1000000400 + pick(400)),
		second = String(+first + 1),
		voucher = "TR-" + (300 + pick(500)),
		fee = (5 + pick(20)) * 1000,
		reversed = pick(2) === 0;
	const gl = {
		time: "04:50",
		desk: "決算担当 ／ 西田",
		title: "同じ旅費が二行",
		term: ["reversal", "reversal", "反対仕訳による取消"],
		message:
			"月末の一覧に同額の旅費が二行あります。朝の担当者に、追加の訂正が必要か伝えてください。",
		context:
			"旅費交通費勘定 " +
			expense +
			"。原証憑 " +
			voucher +
			" は出張一回分です。後から登録された伝票を開いてください。",
		files: [
			doc(
				"FBL3N",
				expense,
				"旅費交通費　／　原証憑 " + voucher + " の全明細",
				["伝票番号", "転記日", "借方", "貸方"],
				[
					[first, "2026-07-29", yen(fee), "—"],
					[
						second,
						"2026-07-31",
						reversed ? "—" : yen(fee),
						reversed ? yen(fee) : "—",
					],
				],
			),
			doc(
				"FB03",
				second,
				"2026-07-31　／　後続伝票",
				["項目", "値"],
				[
					["参照証憑", voucher],
					[
						"伝票内容",
						reversed
							? "取消伝票。取消対象 " + first
							: "旅費計上。取消参照なし。",
					],
					["費用行", (reversed ? "貸方 " : "借方 ") + yen(fee)],
				],
			),
		],
		choices: [
			choice(
				"二重計上を報告し、重複分一件の取消を担当者に依頼する。",
				reversed ? "後続伝票は反対側に転記された取消です。" : "",
			),
			choice(
				"元伝票の取消済みを報告し、正当な出張一件の再計上を確認する。",
				reversed ? "" : "どちらも借方で、取消伝票はありません。",
			),
			choice(
				"二件とも取り消すよう依頼する。",
				"原証憑は正当な出張一件を裏づけています。",
			),
		],
		proof: "この原証憑による現在の費用純額（円、零も可）",
		answer: String(reversed ? 0 : fee * 2),
		note: reversed
			? "借方と貸方が相殺され費用純額は零です。原証憑一件分が最終的に残るかを確認します。"
			: "同じ原証憑について借方の計上が二件あります。正当な一件分を残します。",
		app: "F2217",
		appName: "Display Line Items in General Ledger",
	};
	return [ar, ap, mm, gl].map((c) => ({ ...c, choices: shuffle(c.choices) }));
}
