// Each pair of codes was selected for the meaning of the word in both SAP labels.
const wordPracticeTag = "ドイツ語の単語";
const wordTasks = ["意味を読む", "ドイツ語で答える", "用語を分解"];
const sapWords = [
	[
		"Beleg",
		"Document",
		"伝票",
		"Belegart は「伝票の種類」。Einkaufsbelegposition は Einkauf（購買）＋ Beleg（伝票）＋ Position（明細）で、購買伝票の一行を指す。",
		["BLART", "EKPO", "BLDAT"],
		["証憑", "voucher"],
	],
	[
		"Position",
		"Item",
		"明細",
		"Position は伝票の一行を指す。後ろに Nummer（番号）が付くと Positionsnummer、その行を指定する番号になる。",
		["EKPO", "EBELP", "BUZEI"],
		["line item", "明細行"],
	],
	[
		"Einkauf",
		"Purchasing",
		"購買",
		"Einkaufsorganisation は「購買を担当する組織」。Einkaufsbelegkopf にも同じ Einkauf があり、後ろの s が次の語をつなぐ。",
		["EKORG", "EKKO", "EBELN"],
		["procurement", "購入"],
	],
	[
		"Kopf",
		"Header",
		"ヘッダ",
		"Kopf の元の意味は「頭」。伝票の先頭で全明細に共通する情報を持つ部分を Header と呼ぶ。会計伝票にも購買伝票にもこの語が現れる。",
		["EKKO", "BKPF"],
		["ヘッダー"],
	],
	[
		"Nummer",
		"Number",
		"番号",
		"Belegnummer は伝票の番号、Materialnummer は品目の番号。末尾の Nummer を見つけたら、前の語を読めば何の番号かが分かる。",
		["BELNR", "MATNR", "EBELP"],
		[],
	],
	[
		"Buchung",
		"Posting",
		"転記",
		"Buchungsdatum は帳簿に載せる日、Buchungsschlüssel は転記に使うキー。どちらも Buchung の後に s を挟む。",
		["BUDAT", "BSCHL", "BUKRS"],
		["記帳", "仕訳"],
	],
	[
		"Datum",
		"Date",
		"日付",
		"Belegdatum は伝票に書かれた日、Buchungsdatum は帳簿に転記する日。末尾の Datum が共通し、その前の語で日付の意味が決まる。",
		["BLDAT", "BUDAT", "AUGDT"],
		[],
	],
	[
		"Art",
		"Type",
		"種類",
		"Belegart は伝票を、Kontoart は勘定を分類する。どちらも最後の Art が「何の種類か」と読む手掛かりになる。",
		["BLART", "KOART"],
		["種別", "タイプ", "kind"],
	],
	[
		"Konto",
		"Account",
		"勘定",
		"Kontoart は勘定の種類。Kontonummer des Lieferanten では Konto の後ろに Nummer が付き、「仕入先の勘定番号」と読める。",
		["KOART", "LIFNR", "KOART=S"],
		["口座"],
	],
	[
		"Schlüssel",
		"Key",
		"キー",
		"Schlüssel の元の意味は「鍵」。Buchungsschlüssel は転記キー、Währungsschlüssel は通貨キー。前の語がキーの用途を示す。",
		["BSCHL", "WAERS"],
		["鍵"],
	],
	[
		"Währung",
		"Currency",
		"通貨",
		"Währungsschlüssel は通貨を指定するキー。Hauswährung は会社の帳簿で使う国内通貨で、同じ Währung が末尾に移る。",
		["WAERS", "DMBTR"],
		[],
	],
	[
		"Ausgleich",
		"Clearing",
		"消込",
		"請求と支払を対応づけて消し込むことを Ausgleich と呼ぶ。Datum des Ausgleichs はいつ消し込んだか、Ausgleichsbelegnummer はどの伝票で消し込んだかを表す。",
		["AUGDT", "AUGBL"],
		["消し込み", "消込み"],
	],
	[
		"Menge",
		"Quantity",
		"数量",
		"Bestellmenge は発注した数量。さらに Einheit（単位）が付くと Bestellmengeneinheit となり、「12箱」の「箱」にあたる。",
		["MENGE", "MEINS"],
		["量"],
	],
	[
		"Buchhaltung",
		"Accounting",
		"会計",
		"Buchhaltungsbeleg は会計伝票。その後ろが Kopf なら伝票のヘッダ、Segment なら明細と読める。",
		["BKPF", "BSEG"],
		["bookkeeping", "簿記", "経理"],
	],
	[
		"Bestellung",
		"Purchase Order",
		"発注書",
		"Bestellung は操作の対象となる発注書。後ろの動詞が anlegen なら登録、anzeigen なら照会する。",
		["ME21N", "ME23N"],
		["購買発注", "発注", "注文書"],
	],
	[
		"anzeigen",
		"Display",
		"表示する",
		"SAP の操作名では、何を表示するかを先に置く。Beleg anzeigen は会計伝票の照会、Bestellung anzeigen は購買発注の照会。",
		["FB03", "ME23N"],
		["照会する", "表示", "照会", "show"],
	],
].map(([german, english, japanese, note, codes, synonyms]) => ({
	german,
	note,
	english,
	japanese,
	meaning: english + "（" + japanese + "）",
	synonyms,
	examples: codes.map((code) => rootsByCode.get(code)),
}));

function wordInLabel(label, word, mask) {
	const index = label.toLowerCase().indexOf(word.toLowerCase());
	if (index < 0) throw new Error(word + " missing from " + label);
	const matched = label.slice(index, index + word.length);
	return (
		label.slice(0, index) +
		(mask ? "□" : "[" + matched + "]") +
		label.slice(index + word.length)
	);
}
for (const word of sapWords) {
	const key = "word/" + word.german;
	const second = word.examples[1];
	quizTerms.set(key, {
		english: word.english,
		japanese: word.japanese,
		definition_ja: word.note,
	});
	for (const [task, question] of [
		["read", word.german + " の業務上の意味は？"],
		["recall", word.meaning + " を表すドイツ語の単語は？"],
		[
			"apply",
			second.code +
				" の " +
				wordInLabel(second.german, word.german, true) +
				" で、" +
				word.meaning +
				" を表す □ の単語は？",
		],
	]) {
		const read = task === "read";
		const label = (other) => (read ? other.meaning : other.german);
		const level = { read: 1, recall: 2, apply: 3 }[task];
		dispatchCards.push({
			id: key + "/" + task,
			word,
			wordTask: task,
			desk: "語学",
			kind: wordPracticeTag,
			tags: [wordPracticeTag, wordTasks[level - 1]],
			level,
			question,
			answer: label(word),
			aliases: read
				? [word.english, word.japanese, ...word.synonyms]
				: [germanAscii(word.german)],
			alternatives: sapWords.filter((other) => other !== word).map(label),
			explanation: word.note,
			termKeys: [key],
		});
	}
}

function wordDetail(word) {
	const section = rootElement("div", "");
	section.className = "root-detail word-detail";
	const title = rootElement("p", "");
	title.append(
		germanPronunciation.wordButton(word.german),
		"　",
		rootElement("strong", word.meaning),
	);
	section.append(title, rootElement("p", word.note));
	for (const entry of word.examples) {
		const line = rootElement("p", "");
		line.append(
			rootLink(entry.code, "?lexicon=" + encodeURIComponent(entry.code), true),
			"　",
			germanPronunciation.wordButton(
				wordInLabel(entry.german, word.german, false),
			),
			rootElement("br", ""),
			entry.english + "（" + entry.japanese + "）",
		);
		section.append(line);
	}
	return section;
}
