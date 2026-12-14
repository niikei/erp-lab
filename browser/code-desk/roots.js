// Brackets mark letters to remember. Sources document the names and uses.
const rootEntries = [
	{
		code: "EKPO",
		kind: "表",
		english: "Purchasing Document Item",
		japanese: "購買伝票明細",
		marked: "[E]in[k]aufsbeleg[po]sition",
		parts:
			"Einkauf（購買）＋ Beleg（伝票）＋ Position（明細）。Einkauf の後の s は語のつなぎ。PO を Position と結ぶと、同じ発注書に何行もある明細を思い出せる。",
		exampleEn: "Read the wheel quantity on item 10.",
		exampleJa: "10番明細で車輪の発注数量を確認する。",
		source: purchasingItemSource,
	},
	{
		code: "EKKO",
		kind: "表",
		english: "Purchasing Document Header",
		japanese: "購買伝票ヘッダ",
		marked: "[E]in[k]aufsbeleg[ko]pf",
		parts:
			"Einkauf（購買）＋ Beleg（伝票）＋ Kopf（頭・ヘッダ）。一枚の発注書に一つのヘッダがある。末尾の KO を Kopf と結ぶ。",
		exampleEn: "Who is the supplier on this purchase order?",
		exampleJa: "この発注書の仕入先はどこか。",
		source: purchasingHeaderSource,
	},
	{
		code: "EBELN",
		also: ["Belegnummer des Einkaufsbelegs"],
		kind: "列",
		english: "Purchasing Document Number",
		japanese: "購買伝票番号",
		marked: "[E]inkaufs[bel]eg[n]ummer",
		parts:
			"Einkauf（購買）＋ Beleg（伝票）＋ Nummer（番号）。EBELN は一枚の発注書に共通する。",
		exampleEn: "Both items have the same purchasing document number.",
		exampleJa: "二つの明細には同じ購買伝票番号が付いている。",
		source:
			"https://help.sap.com/docs/SAP_ERP/96bf9ad642cf4b26a29595e3d573fb8c/fec53342dcd64a3895d511c1605b208d.html?locale=de-DE",
	},
	{
		code: "EBELP",
		kind: "列",
		english: "Item Number of Purchasing Document",
		japanese: "購買伝票の明細番号",
		marked: "[P]ositionsnummer des [E]inkaufs[bel]egs",
		mnemonic: "E（Einkauf・購買）＋ BEL（Beleg・伝票）＋ P（Position・明細）",
		parts:
			"Positionsnummer は「明細番号」、des Einkaufsbelegs は「購買伝票の」。日本語の順に「購買・伝票・明細」と読むと、E・BEL・P の順に綴れる。",
		exampleEn:
			"On purchase order 4500001234, item 00010 is the wheel and item 00020 is the saddle.",
		exampleJa:
			"発注書4500001234では、車輪の明細番号は00010、サドルの明細番号は00020。",
		source: purchasingItemSource,
	},
	{
		code: "EKORG",
		kind: "列",
		english: "Purchasing Organization",
		japanese: "購買組織",
		marked: "[E]in[k]aufs[org]anisation",
		parts:
			"Einkauf（購買）＋ Organisation（組織）。契約条件を取り決める組織に注目する。",
		exampleEn: "Which purchasing organization negotiated these terms?",
		exampleJa: "この条件を取り決めた購買組織はどこか。",
		source: purchasingHeaderSource,
	},
	{
		code: "EKGRP",
		kind: "列",
		english: "Purchasing Group",
		japanese: "購買グループ",
		marked: "[E]in[k]äufer[gr]u[p]pe",
		parts: "Einkäufer（購買担当者）＋ Gruppe（グループ）。担当チームなら GRP。",
		exampleEn: "Call the purchasing group responsible for this order.",
		exampleJa: "この発注を担当する購買グループに連絡する。",
		source: purchasingHeaderSource,
	},
	{
		code: "MATNR",
		kind: "列",
		english: "Material Number",
		japanese: "品目番号",
		marked: "[Mat]erial[n]umme[r]",
		parts: "Material（品目）＋ Nummer（番号）。末尾 NR は BELNR にも現れる。",
		exampleEn: "Use the material number to find the wheel.",
		exampleJa: "品目番号で車輪を探す。",
		source: purchasingItemSource,
	},
	{
		code: "WERKS",
		kind: "列",
		english: "Plant",
		japanese: "プラント",
		marked: "[Werk]",
		parts: "Werk は工場・事業所。WERKS の最初の四文字に残る。",
		exampleEn: "Which plant receives the wheels?",
		exampleJa: "車輪を受け入れるプラントはどこか。",
		source: purchasingItemSource,
	},
	{
		code: "LGORT",
		kind: "列",
		english: "Storage Location",
		japanese: "保管場所",
		marked: "[L]a[g]er[ort]",
		parts: "Lager（倉庫・保管）＋ Ort（場所）。プラント内の在庫区分を読む。",
		exampleEn: "Check the storage location within the plant.",
		exampleJa: "プラント内の保管場所を確認する。",
		source: purchasingItemSource,
	},
	{
		code: "MENGE",
		kind: "列",
		english: "Purchase Order Quantity",
		japanese: "発注数量",
		marked: "Bestell[menge]",
		parts:
			"Bestell は発注、Menge は数量。この辞典では発注明細 EKPO の意味を扱う。",
		exampleEn: "We ordered twelve boxes.",
		exampleJa: "12箱を発注した。",
		source: purchasingItemSource,
	},
	{
		code: "MEINS",
		kind: "列",
		english: "Order Unit",
		japanese: "発注単位",
		marked: "Bestellmengeneinheit",
		parts: "Bestellmenge（発注数量）＋ Einheit（単位）。12箱の「箱」にあたる。",
		exampleEn: "The order unit is a box.",
		exampleJa: "発注単位は箱である。",
		source: purchasingItemSource,
	},
	{
		code: "BKPF",
		kind: "表",
		english: "Accounting Document Header",
		japanese: "会計伝票ヘッダ",
		marked: "[B]uchhaltungsbeleg[k]o[pf]",
		parts:
			"Buchhaltung（簿記・会計）＋ Beleg（伝票）＋ Kopf（ヘッダ）。購買の EKKO と末尾の語が共通する。",
		exampleEn: "Check the posting date in the document header.",
		exampleJa: "伝票ヘッダの転記日を確認する。",
		source: memoryNotes.BKPF.source,
	},
	{
		code: "BUKRS",
		kind: "列",
		english: "Company Code",
		japanese: "会社コード",
		marked: "[Bu]chungs[kr]ei[s]",
		parts: "Buchung（記帳）＋ Kreis（範囲）。どの会社の帳簿に載るのかを表す。",
		exampleEn: "Post this invoice to company code 1000.",
		exampleJa: "この請求書を会社コード1000に転記する。",
		source: fiItemsSource,
	},
	{
		code: "BELNR",
		kind: "列",
		english: "Accounting Document Number",
		japanese: "会計伝票番号",
		marked: "[Bel]eg[n]umme[r]",
		parts:
			"Beleg（伝票）＋ Nummer（番号）。会社コード・会計年度と合わせて一伝票を指定する。",
		exampleEn: "Enter the document number shown on the posting receipt.",
		exampleJa: "転記結果に表示された伝票番号を入力する。",
		source: fiItemsSource,
	},
	{
		code: "BLART",
		kind: "列",
		english: "Document Type",
		japanese: "伝票タイプ",
		marked: "[B]e[l]eg[art]",
		parts: "Beleg（伝票）＋ Art（種類）。一枚の伝票全体を分類する。",
		exampleEn: "Check the document type before posting.",
		exampleJa: "転記前に伝票タイプを確認する。",
		source: fiItemsSource,
	},
	{
		code: "BUDAT",
		also: ["Buchungsdatum im Beleg"],
		kind: "列",
		english: "Posting Date",
		japanese: "転記日",
		marked: "[Bu]chungs[dat]um",
		parts: "Buchung（記帳）＋ Datum（日付）。帳簿に載せる日。",
		exampleEn: "Post the invoice on April 1.",
		exampleJa: "請求書は4月1日付で転記する。",
		source: fiDatesSource,
	},
	{
		code: "BLDAT",
		also: ["Belegdatum im Beleg"],
		kind: "列",
		english: "Document Date",
		japanese: "伝票日付",
		marked: "[B]e[l]eg[dat]um",
		parts: "Beleg（証憑）＋ Datum（日付）。原本に書かれた日を読む。",
		exampleEn: "The invoice is dated March 31.",
		exampleJa: "請求書の日付は3月31日である。",
		source: fiDatesSource,
	},
	{
		code: "GJAHR",
		kind: "列",
		english: "Fiscal Year",
		japanese: "会計年度",
		marked: "[G]eschäfts[jahr]",
		parts:
			"Geschäft（事業）＋ Jahr（年）。伝票番号を探すときは年度も指定する。",
		exampleEn: "Which fiscal year does the document belong to?",
		exampleJa: "この伝票はどの会計年度に属するか。",
		source: invoiceFieldsSource,
	},
	{
		code: "BSCHL",
		kind: "列",
		english: "Posting Key",
		japanese: "転記キー",
		marked: "[B]uchungs[schl]üssel",
		parts:
			"Buchung（記帳）＋ Schlüssel（キー）。各明細の勘定タイプや借貸に関わる。",
		exampleEn: "Check the posting key on the supplier line.",
		exampleJa: "仕入先明細の転記キーを確認する。",
		source: fiItemsSource,
	},
	{
		code: "KOART",
		kind: "列",
		english: "Account Type",
		japanese: "勘定タイプ",
		marked: "[Ko]nto[art]",
		parts:
			"Konto（勘定）＋ Art（種類）。BLART の Art は伝票の種類を、KOART の Art は勘定の種類を表す。",
		exampleEn: "Which account type is on this line?",
		exampleJa: "この明細の勘定タイプは何か。",
		source: fiItemsSource,
	},
	{
		code: "SHKZG=S",
		kind: "値",
		english: "Debit",
		japanese: "借方",
		marked: "[S]oll",
		parts: "Soll は借方。借貸区分 SHKZG の値 S に対応する。",
		exampleEn: "The expense line is a debit.",
		exampleJa: "費用明細は借方にある。",
		source:
			"https://help.sap.com/docs/SAP_S4HANA_CLOUD/bb9f1469daf04bd894ab2167f8132a1a/0a20db54910c4d209e0f721366db1f7a.html?locale=de-DE",
	},
	{
		code: "SHKZG=H",
		kind: "値",
		english: "Credit",
		japanese: "貸方",
		marked: "[H]aben",
		parts: "Haben は貸方。借貸区分 SHKZG の値 H に対応する。",
		exampleEn: "The supplier line is a credit.",
		exampleJa: "仕入先明細は貸方にある。",
		source:
			"https://help.sap.com/docs/SAP_S4HANA_CLOUD/bb9f1469daf04bd894ab2167f8132a1a/0a20db54910c4d209e0f721366db1f7a.html?locale=de-DE",
	},
	{
		code: "KOART=D",
		kind: "値",
		english: "Customer",
		japanese: "得意先",
		marked: "[D]ebitor",
		parts: "Debitor は自社に代金を支払う債務者。得意先勘定を D で表す。",
		exampleEn: "Find the open item on the customer account.",
		exampleJa: "得意先勘定の未消込明細を探す。",
		source:
			"https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/651d8af3ea974ad1a4d74449122c620e/d791d7531a4d414de10000000a174cb4.html?locale=de-DE",
	},
	{
		code: "KOART=K",
		kind: "値",
		english: "Vendor",
		japanese: "仕入先",
		marked: "[K]reditor",
		parts: "Kreditor は自社に対する債権者。仕入先勘定を K で表す。",
		exampleEn: "The payable is on the vendor account.",
		exampleJa: "買掛金は仕入先勘定に計上されている。",
		source:
			"https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/651d8af3ea974ad1a4d74449122c620e/d791d7531a4d414de10000000a174cb4.html?locale=de-DE",
	},
	{
		code: "FB03",
		kind: "T-code",
		english: "Display Document",
		japanese: "会計伝票照会",
		marked: "Beleg anzeigen",
		parts:
			"Beleg（伝票）＋ anzeigen（表示する）。FB は Financial Accounting の F と Beleg の B を結んで覚える。末尾は同じ伝票に対する操作を区別する。FB01 は転記、FB02 は変更、FB03 は照会。",
		exampleEn: "Display the posted accounting document.",
		exampleJa: "転記済みの会計伝票を照会する。",
		source:
			"https://help.sap.com/docs/SAP_ERP/8edd56c114e74a5e9dff41c8c7add5ae/beaba92fa06e48bca62b0fb393318f2a.html?locale=de-DE",
	},
	{
		code: "ME21N",
		kind: "T-code",
		english: "Create Purchase Order",
		japanese: "購買発注登録",
		marked: "Bestellung anlegen",
		parts:
			"Bestellung（発注）＋ anlegen（登録する）。ME2 と N の間に 1 を入れる。",
		exampleEn: "Create a purchase order for twelve wheels.",
		exampleJa: "車輪12個の発注書を作成する。",
		source:
			"https://help.sap.com/docs/s4hana-cloud-best-practices/legal-control-1w8-ch/manage-purchase-orders-e1a4027ca140402282b5ab8ef9c91e7c?locale=de-DE",
	},
	{
		code: "ME23N",
		kind: "T-code",
		english: "Display Purchase Order",
		japanese: "購買発注照会",
		marked: "Bestellung anzeigen",
		parts:
			"Bestellung（発注）＋ anzeigen（表示する）。同じ発注書を開いて読む操作は 3。",
		exampleEn: "Display the purchase order before receiving the wheels.",
		exampleJa: "車輪を受け入れる前に発注書を照会する。",
		source:
			"https://help.sap.com/docs/s4hana-cloud-best-practices/legal-control-1w8-ch/manage-purchase-orders-e1a4027ca140402282b5ab8ef9c91e7c?locale=de-DE",
	},
	{
		code: "BSEG",
		kind: "表",
		english: "Accounting Document Segment",
		japanese: "会計伝票明細",
		marked: "[B]uchhaltungsbeleg[seg]ment",
		parts:
			"Buchhaltung（会計）＋ Beleg（伝票）＋ Segment（部分）。借方と貸方の各行を読む。",
		exampleEn: "Read the supplier line in the entry view.",
		exampleJa: "入力ビューで仕入先明細を確認する。",
		source:
			"https://help.sap.com/docs/SAP_BUSINESS_INTEGRITY_SCREENING/fb4b24fa467c4339ae45ab035e625787/d8a956539a2f4e3fe10000000a441470.html?locale=de-DE",
	},
	{
		code: "EKBE",
		also: ["Historie zum Einkaufsbeleg"],
		kind: "表",
		english: "Purchasing Document History",
		japanese: "購買伝票履歴",
		marked: "Bestellentwicklung",
		parts:
			"SAP のテーブル説明は Historie zum Einkaufsbeleg。購買でこの履歴を呼ぶときの語が Bestellentwicklung で、Entwicklung は推移を表す。発注明細に参照された入庫・請求の履歴をたどる。",
		exampleEn: "Has a receipt been posted for item 10?",
		exampleJa: "10番明細について入庫は転記されているか。",
		source: purchasingItemSource,
	},
	{
		code: "AUGDT",
		kind: "列",
		english: "Clearing Date",
		japanese: "消込日",
		marked: "Datum des Ausgleichs",
		parts:
			"Datum（日付）と Ausgleich（消込）。AUGDT はいつ、AUGBL はどの伝票で消し込んだかを示す。",
		exampleEn: "The invoice was cleared on April 2.",
		exampleJa: "請求明細は4月2日に消し込まれた。",
		source: fiItemsSource,
	},
	{
		code: "AUGBL",
		also: ["Belegnummer des Ausgleichsbelegs"],
		kind: "列",
		english: "Clearing Document Number",
		japanese: "消込伝票番号",
		marked: "[Au]s[g]leichs[b]e[l]egnummer",
		parts:
			"Ausgleich（消込）＋ Belegnummer（伝票番号）。消込の相手を調べるときにたどる番号。",
		exampleEn: "Open the clearing document for this invoice.",
		exampleJa: "この請求に対応する消込伝票を開く。",
		source: fiItemsSource,
	},
	{
		code: "BUZEI",
		also: ["Buchungszeile", "Buchungszeile des Buchhaltungsbelegs"],
		kind: "列",
		english: "Line Item Number",
		japanese: "会計伝票内の明細番号",
		marked: "Belegposition",
		parts:
			"Beleg（伝票）＋ Position（明細）。SAP の別の項目説明では Buchungszeile des Buchhaltungsbelegs。BU を Buchung（記帳）、ZEI を Zeile（行）と結ぶ。",
		exampleEn: "Compare lines 1 and 2 of the document.",
		exampleJa: "同じ伝票の1番と2番の明細を比較する。",
		source: fiItemsSource,
	},
	{
		code: "LIFNR",
		kind: "列",
		english: "Supplier Account Number",
		japanese: "仕入先勘定番号",
		marked: "Kontonummer des Lieferanten",
		parts:
			"Kontonummer は勘定番号、Lieferant は仕入先。NR は Nummer に結び付ける。",
		exampleEn: "Check the supplier account on the order.",
		exampleJa: "発注書の仕入先勘定を確認する。",
		source: purchasingHeaderSource,
	},
	{
		code: "WAERS",
		kind: "列",
		english: "Currency Key",
		japanese: "通貨コード",
		marked: "Währungsschlüssel",
		parts:
			"Währung（通貨）＋ Schlüssel（キー）。Ä を AE と転写すると、WAERS の冒頭と対応する。",
		exampleEn: "Which currency is this amount in?",
		exampleJa: "この金額の通貨は何か。",
		source: fiDatesSource,
	},
	{
		code: "DMBTR",
		kind: "列",
		english: "Amount in Local Currency",
		japanese: "国内通貨額",
		marked: "[B]e[t][r]ag in Hauswährung",
		parts:
			"Betrag（金額）と Hauswährung（国内通貨）。会社コードの通貨に換算した額を読む。",
		exampleEn: "Read the amount in company code currency.",
		exampleJa: "会社コード通貨での金額を確認する。",
		source:
			"https://help.sap.com/docs/SAP_ERP/29e1b7170a344430b27643ca050d4247/883c36861f874739a916df63ab6d7ca0.html?locale=de-DE",
	},
	{
		code: "KOART=S",
		kind: "値",
		english: "G/L Account",
		japanese: "総勘定元帳勘定",
		marked: "[S]achkonto",
		mnemonic:
			"KOART は Konto（勘定）＋ Art（種類）。この欄の S はドイツ語の Sachkonto の頭文字。",
		parts:
			"コピー用紙を買ったら、代金を「消耗品費」に記録する。会社の帳簿でこのように科目ごとに金額を集める勘定が G/L Account（General Ledger Account、総勘定元帳勘定）。消耗品費の明細では、勘定タイプ欄に S が入る。",
		exampleEn:
			"Which G/L account should I use for the printer paper? — Office supplies expense.",
		exampleJa: "「コピー用紙代はどの勘定に入れますか」「消耗品費です」",
		source:
			"https://learning.sap.com/courses/customizing-financial-document-control-de/belegarten-in-der-finanzbuchhaltung-erlautern_a54dfcc1-872f-46fa-918a-c667af4f7169_de-DE",
	},
];

const fiSlObjects =
	"https://help.sap.com/docs/PRODUCT_ID/49fc4b036bc14cceb9bcf1a45e472f20/cabad953189a424de10000000a174cb4.html";
const fiSlSummary =
	"https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/b6995ca88c524372b0609345b693f8d5/cdbad953189a424de10000000a174cb4.html";
const ledgerFields =
	"https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/5e23dc8fe9be4fd496f8ab556667ea05/fd580cf2e367456c814bb637ff36032c.html";
for (const [code, marked, mnemonic, source, keywords] of [
	[
		"ACDOCA",
		"Einzelposten des umfassenden Buchungsbelegs",
		memoryNotes.ACDOCA.cue,
		"https://help.sap.com/doc/a9616f4a29354fc297c58499b754e3f8/2023.000/de-DE/loio4857c0540cf5ef05e10000000a4450e5.pdf#page=170",
	],
	[
		"RACCT",
		"Kontonummer",
		"R（Receiver）＋ ACCT（Account）。特殊目的元帳（FI-SL）で送り手に替えると SACCT（Sender ＋ Account）。勘定を表す末尾の4文字は同じ。",
		fiSlObjects,
		"Receiver Account SACCT Empfängerkonto 勘定コード G/L Account Number",
	],
	[
		"RBUKRS",
		"[Bu]chungs[kr]ei[s]",
		"R ＋ BUKRS。帳簿の範囲を表す Buchungskreis は同じ。どの表を開いたかで、先頭に R を付けるかを決める。",
		"https://help.sap.com/docs/BI_CONTENT_757/a8bf810ad0e94bb4a6527e93881dab18/2d508853f65d3d58e10000000a174cb4.html?locale=en-US",
		"SBUKRS GLPCA",
	],
	[
		"RLDNR",
		"Ledger in der Hauptbuchhaltung",
		"R ＋ LD ＋ NR。LD を Ledger、NR を Nummer（番号）に結び付ける。0L はゼロ・エルと読む。",
		ledgerFields,
	],
	[
		"RCNTR",
		"Kostenstelle",
		"R（Receiver）＋ CNTR（Center）。費用を受ける組立部門の行で、組立を探すなら R、配賦元の工場共通を探すなら S。",
		fiSlSummary,
		"Receiver Cost Center 原価センター",
	],
	[
		"SCNTR",
		"[S]enderkostenstelle",
		"S（Sender）＋ CNTR（Center）。Senderkostenstelle は Sender（送り手）と Kostenstelle（原価センタ）に分けて読める。",
		fiSlSummary,
		"配賦元",
	],
]) {
	const term = quizTerms.get(code.toLowerCase());
	rootEntries.push({
		code,
		kind: code === "ACDOCA" ? "表" : "列",
		english: term.english.replace(/ \([^()]+\)$/, ""),
		japanese: term.japanese,
		marked,
		mnemonic,
		source,
		keywords,
		journalField: code !== "ACDOCA",
		parts:
			code === "RACCT"
				? "ACDOCA では Account Number（勘定番号）。費用を借方、預金を貸方に記帳すれば、両方の行に RACCT が入る。先頭の R から借方・貸方は判定できない。"
				: term.definition_ja,
		exampleEn: term.example_en,
		exampleJa: term.example_ja,
	});
}

// SAP GUI names with a verified German label and an offline pronunciation.
for (const [code, german, source] of [
	[
		"SE16H",
		"Allgemeine Tabellenanzeige",
		"https://help.sap.com/docs/SUPPORT_CONTENT/fiaccounting/3361880929.html",
	],
	[
		"SU01",
		"Benutzerpflege",
		"https://help.sap.com/saphelp_scm700_ehp02/helpdata/de/59/333a5224ecb810e10000000a44176d/content.htm",
	],
	[
		"SU10",
		"Benutzerpflege: Massenpflege",
		"https://help.sap.com/saphelp_scm700_ehp02/helpdata/de/59/333a5224ecb810e10000000a44176d/content.htm",
	],
	[
		"PFCG",
		"Rollenpflege",
		"https://help.sap.com/docs/ERP_HCM_SPV/d3bc4479e3344626be836c03a5c6962f/8103dd5321e8424de10000000a174cb4.html?locale=de-DE",
	],
	...["RZ10", "RZ11"].map((code, i) => [
		code,
		["Profile bearbeiten", "Profilparameter pflegen"][i],
		"https://help.sap.com/saphelp_snc700_ehp04/helpdata/de/5a/860a509ece466ce10000000a423f68/content.htm",
	]),
]) {
	const term = quizTerms.get(code.toLowerCase());
	rootEntries.push({
		code,
		kind: "T-code",
		english: term.english.replace(/ \([^()]+\)$/, ""),
		japanese: term.japanese,
		marked: german,
		parts: term.definition_ja,
		exampleEn: term.example_en,
		exampleJa: term.example_ja,
		source,
	});
}
