// Each guide opens the same working ledger and uses the same validation as its shift.
let guidedShift = false;
const guideSelection = { query: "", group: "", last: "" };
const guideRoutes = [
	[
		"工場の製造・購買",
		"month-one month-two transactions partial-invoices purchase-desk grir-desk grir-maintenance gl-items-desk gl-clearing production-variance month-end-wip plant-services distribution-rounding",
	],
	[
		"仕訳・元帳・決算",
		"fb01 journal-review balance-desk negative-posting statement-desk bank-presentation new-year-close management-ledger invoice-tax equipment foreign-currency cutover",
	],
	[
		"売掛金・買掛金",
		"partner-items partner-history payment-dates cash-matching wrong-customer correct-customer wrong-clearing reset-clearing finance-desk supplier-advance payment-differences payment-run payment-review dunning",
	],
	[
		"銀行・資金集中",
		"bank bank-items bank-file-books bank-balances cash-position cash-forecast pool treasury-payment transfer-evidence pool-return pool-interest-desk pool-interest",
	],
	[
		"BASIS・開発",
		"job-scheduling spool-delivery process-monitor application-jobs triage authorization-desk basis restore transport-organizer stms se16h abap program",
	],
];
const guideCodes = {
	"spool-delivery": "SP01 SM37",
	"cash-position": "F5380 F5399 F5175 F111",
	"bank-balances": "F5175 F1564 F1520",
	"cash-forecast": "F2332 F0735 F3265",
	fb01: "FB01 FB03",
	transactions: "ME21N MIGO MIRO FB60 FB70 F-28 F-32 F-53 FB08 FBRA",
	"journal-review": "F2547A F2728 F2729 F2293",
	"balance-desk": "FAGLB03 F0707A",
	"statement-desk": "F.01 F0708 W0161",
	"purchase-desk": "ME23N",
	"grir-desk": "MR11 MR11SHOW",
	"gl-items-desk": "F2217 FBL3N F.13 FBRA",
	"partner-items": "F0711 F0712 FBL1N FBL5N",
	"payment-review": "F110 F0770 F6782",
	dunning: "F150",
	bank: "FF_5 F1680 F1564 F6388",
	"bank-items": "F1520",
	pool: "F3266A F3265 F0691",
	"transfer-evidence": "F0691 F1564",
	"treasury-payment": "F111 F0691 F1520",
	"pool-interest-desk": "ZPOOL_INT",
	"process-monitor": "SM51 SM50 SM66",
	"application-jobs": "F1240",
	"job-scheduling": "SM36 SM37 SP01",
	triage: "SM37 ST22 SM13 SM21 SM12",
	basis: "SM37 SM13 ST22",
	"authorization-desk": "SU53 SU56 ZFI_AUTH",
	"transport-organizer": "SE09 SE10 STMS",
	stms: "SE09 SE10 STMS",
	se16h: "SE16H SELECT BKPF ACDOCA",
};
const firstGuideJobs = ["month-one", "triage", "pool"];
// These introductions precede the first instruction and remain available on later steps.
const guideFoundations = [
	[
		"購買と製造",
		"工場は材料を注文し、受け取り、製品に加工します。注文を出した日、倉庫に品物が届いた日、請求書が届いた日は別々に記録できます。",
		"発注書は「何を何個頼んだか」、入庫記録は「実際に何個届いたか」を示します。まず品物の名前と数量を探しましょう。",
	],
	[
		"会計と決算",
		"経理は、会社のお金や財産、返済する義務の変化を記録します。一件の出来事を勘定という分類ごとに分けて記したものを Journal Entry（仕訳）と呼びます。",
		"問い合わせの日付を確かめましょう。その日までの仕訳を勘定ごとに集めると、預金や費用の残高を調べられます。",
	],
	[
		"売掛金と買掛金",
		"代金を後で受け取る販売では、売った日から入金まで「受け取る権利」が残ります。これが売掛金です。仕入れた側が後で支払う義務は買掛金です。",
		"相手の名前、請求番号、金額を探しましょう。請求と入出金を対応づける Clearing（消込）を行うと、残っている請求が分かります。",
	],
	[
		"銀行と資金集中",
		"銀行が記録したお金の出入りと、会社が帳簿に記録した入出金を照らし合わせます。グループ会社間で資金を移せば、送り手と受け手はそれぞれ自分の帳簿に記録します。",
		"どちらの会社のどの口座を見ていますか。銀行の通知で、金額と入出金の向きを確かめましょう。",
	],
	[
		"BASIS とシステム運用",
		"BASIS は SAP システムを動かす技術運用の分野です。たとえば「夜中の月末処理が終わったか」と聞かれたら、その処理を実行した記録を調べます。",
		"対象のシステム、利用者、時刻を控えましょう。練習画面の QAS は検証用システムです。UTC は観測に使う共通の時刻です。",
	],
];
const guideSubjects = {
	"spool-delivery": [
		"Output Request（出力依頼）",
		"保存した帳票を、決めた装置で何部出すかという指示です。経理が帳票を作ると、その数字は倉庫のプリンターにも送れます。",
		"「棚に紙が見当たらない」と連絡が来ました。まず帳票に数字があるか、次にどの装置へ送ったかを見てみましょう。",
	],
	"cash-position": [
		"Short-Term Cash Positioning（短期資金ポジション）",
		"銀行から届いた残高に、これから動くお金を加えて、使う予定の口座にいくら残るかを調べます。",
		"銀行がすでに引いた振込を、これから引く予定にも残してよいでしょうか。通帳の二行を支払指図と見比べてみましょう。",
	],
	"bank-balances": [
		"銀行が知らせる残高",
		"通帳に載った日と、銀行が利息の計算に使う日はずれることがあります。今すぐ使える金額を銀行が別に知らせることもあります。",
		"工場の通帳から80,000円が引かれました。担当者に返事をする前に、銀行の記帳日と起算日を見てみましょう。",
	],
	"cash-forecast": [
		"Liquidity Forecast（資金繰り予測）",
		"取引先からいつお金が入り、いつ支払うかを見積もって、将来の口座残高を調べる仕事です。",
		"今日は預金があっても、次の入金より先に仕入代金の支払日が来ることがあります。今月末の口座と来月の支払予定を順に見てみましょう。",
	],
	"job-scheduling": [
		"Background Job（バックグラウンドジョブ）",
		"システムに任せて実行する一まとまりの仕事です。何をするかをステップに、いつ始めるかを開始条件に記録します。",
		"経理が欲しいのは朝の試算表です。まずいつの、どの会社の金額が必要かを読み取り、終了後は帳票の預金額を確かめます。",
	],
	"treasury-payment": [
		"Outgoing Bank Clearing Account（出金仮勘定）",
		"会社が支払の処理を済ませてから、銀行が口座から引き落としたことを確認するまで、支払額を一時的に記録する勘定です。",
		"工場に貸す35,000円について、親会社の担当者が支払を実行します。まず貸付金と仮勘定の二行を見て、次に銀行通知を開きましょう。",
	],
	triage: [
		"Background Job（バックグラウンドジョブ）",
		"人が画面を操作していない間に、システムに実行させる仕事です。毎晩の集計を一回分だけ調べるには、ジョブ名に加えて実行日時を確かめます。",
		"夜間の処理が止まった、と工場経理から連絡が来ました。どの実行で何が起きたかを、記録を見ながら追いましょう。",
	],
	"process-monitor": [
		"Work Process（ワークプロセス）",
		"SAP のサーバで一度に一つの要求を処理する実行単位です。一つのインスタンスには複数のワークプロセスがあり、空いているものは次の要求を待ちます。",
		"月末処理がどのサーバで走っているかを探します。BTC は裏で仕事を実行する種類、Running は処理中、Waiting は次の要求を待っている状態です。",
	],
	"authorization-desk": [
		"Authorization（権限）",
		"誰がどの会社で何の操作をできるかを決める許可です。画面を開く許可と、そこで特定の会社の伝票を表示する許可は別々に検査されます。",
		"利用者から「伝票が開けません」と連絡がありました。本人の操作と、システムが拒否した条件を照合しましょう。",
	],
	se16h: [
		"Table（テーブル）",
		"同じ種類の記録を、行と列に並べたものです。FI では一枚の伝票の共通情報と、勘定別の明細を別々に調べられます。",
		"SE16H は記録を条件で絞って読むための入口です。列名と伝票番号を確かめ、対象の行を探しましょう。",
	],
	"transport-organizer": [
		"Transport Task（移送タスク）",
		"開発担当者が、何を変更したかを残す記録です。二人で一つの帳票を作るときは、各人のタスクを親の移送依頼にまとめます。",
		"工場の経理は証憑別の帳票を待っています。まず依頼番号を開き、誰のタスクに続きの作業があるかを調べましょう。",
	],
	stms: [
		"Transport Request（移送依頼）",
		"開発でまとめた変更を別の SAP システムへ運ぶ単位です。変更が検証環境に着いたかは、その環境の取込履歴で調べます。",
		"どの依頼を、どの環境へ、いつ取り込んだのかを順番に読みましょう。",
	],
	restore: [
		"Backup（バックアップ）",
		"障害に備えて保存しておくデータの写しです。復旧後に残高や件数を元の記録と比べると、どこまで戻ったかを調べられます。",
		"復旧先と対象時刻を確かめてから、記録を照合します。",
	],
	pool: [
		"Cash Pooling（資金集中）",
		"グループ内で余った資金を集め、必要な会社に回す仕組みです。実際にお金を移すと、預金の増減と、会社間の貸し借りが生じます。",
		"工場が送り手なら工場の預金は減ります。受け手側の銀行通知を開き、相手にも着金したか確かめましょう。",
	],
	"application-jobs": [
		"Application Job（アプリケーションジョブ）",
		"請求や集計などの業務を、画面をずっと開かなくても実行できるようにした仕事です。一回の実行にログ（経過の記録）と結果が付くことがあります。",
		"経理が頼んだ集計の結果を探します。同じ名前で何回も実行できるので、会社と実行番号まで照合しましょう。",
	],
};
const relatedGuideSubjects = [
	[
		"fb01",
		"Journal Entry（仕訳）",
		"銀行から手数料を引かれたら、預金が減り、費用が増えます。一件の出来事をこうして勘定別の行に分けた記録が仕訳です。",
		"銀行通知の日付・番号・金額を見つけてから、同じ内容の伝票を一枚作ります。",
	],
	[
		"journal-review",
		"Journal Entry Verification（仕訳の審査）",
		"作った仕訳を別の担当者が点検してから帳簿に載せる手続きです。申請した時刻と転記された時刻を区別します。",
		"銀行通知の手数料と申請額を見比べ、どの版を承認できるか考えましょう。",
	],
	[
		"balance-desk",
		"Account Balance（勘定残高）",
		"ある日までに記録された借方と貸方の差です。同じ勘定でも、日付を変えると後日の訂正が加わります。",
		"費用が一度多く記帳されています。対象の月を選び、費用と預金を順に調べます。",
	],
	[
		"negative-posting",
		"Negative Posting（マイナス転記）",
		"誤って記帳した元の側の取引高を減額する訂正方法です。残高が戻っても、各側の合計がどう動いたかは訂正方法によって異なります。",
		"費用の借方欄を訂正の前後で比べてみましょう。",
	],
	[
		"statement-desk bank-presentation",
		"Financial Statement（財務諸表）",
		"帳簿の金額を集めて、資産や負債、収益や費用として示した表です。預金口座が借越なら、銀行に返す義務が生じています。",
		"二つの基準日で同じ口座を読み、財産と返済義務のどちらに表示されるかを確かめます。",
	],
	[
		"new-year-close",
		"Accrual（見越計上）",
		"すでに使った電力の請求書が年明けに届く場合、使った年の費用を見積もって記録します。",
		"電気を使った月と請求書が届いた月を確かめ、見積額と確定額を比べましょう。",
	],
	[
		"management-ledger",
		"Ledger（元帳）",
		"取引を勘定ごとに蓄積する帳簿です。目的が違えば別の元帳で、追加の調整を記録することがあります。",
		"同じ費用勘定を二つの元帳で開き、片方だけに載った調整を探します。",
	],
	[
		"invoice-tax",
		"Input Tax（仕入税額）",
		"仕入れで支払う税込額のうち、税として区分して記録する額です。税の扱いは請求書と税コードで確かめます。",
		"まず請求書の金額が税込か税抜かを読みましょう。",
	],
	[
		"equipment",
		"Depreciation（減価償却）",
		"何年も使う設備の取得額を、その使用期間に分けて費用に計上する手続きです。",
		"設備番号を確かめ、取得時から売却・処分までの償却額を追います。",
	],
	[
		"foreign-currency",
		"Foreign Currency Valuation（外貨評価）",
		"外貨建ての未決済額を、基準日のレートを使って会社の通貨で評価します。外貨額が同じでも円換算額は変わります。",
		"請求の日と決算の日のレートを区別し、評価差額を読みましょう。",
	],
	[
		"cutover",
		"Opening Balance（開始残高）",
		"新しい帳簿に引き継ぐ開始時点の金額です。後で代金を回収するには、合計のほかに未決済の請求ごとの期日も必要です。",
		"得意先ごとの請求番号と元の支払期日が新しい帳簿で見つかるかを調べます。",
	],
	[
		"partial-invoices purchase-desk",
		"Purchase Order History（発注履歴）",
		"一つの注文に対し、いつ何個届き、どの請求書を受け取ったかを並べた記録です。納品も請求も複数回に分かれることがあります。",
		"同じ発注明細に属する入庫数量と請求数量を別々に足してみましょう。",
	],
	[
		"grir-desk grir-maintenance",
		"GR/IR Clearing Account（入庫・請求仮勘定）",
		"品物を受け取る日と請求書を受け取る日がずれるため、両方の記録をつなぐ勘定を使います。",
		"発注番号を選び、届いた分に見合う請求がそろったか確かめましょう。",
	],
	[
		"gl-items-desk gl-clearing",
		"Open Item（未消込明細）",
		"対応する取引とまだ結びつけていない一行の記録です。複数行の合計が零でも、一行ずつの対応づけが済んでいるとは限りません。",
		"発注番号と基準日で絞り、行ごとに消込伝票番号があるかを見ます。",
	],
	[
		"production-variance",
		"Production Variance（製造差異）",
		"製品を作るのに実際にかかった原価と、基準にした原価との差です。",
		"同じ製造指図に材料と賃金を集め、完成分の金額と比べます。",
	],
	[
		"month-end-wip",
		"Work in Process（仕掛品）",
		"月末にまだ組み立てている途中の製品です。投入した材料や賃金のうち、未完成分に対応する原価が残ります。",
		"何台に着手して何台が完成したかを確かめましょう。",
	],
	[
		"plant-services distribution-rounding",
		"Cost Allocation（原価配賦）",
		"複数の部署が一緒に使ったサービスの費用を、利用量などの基準で分けて負担させることです。",
		"受け手の部署と配分の重みを読み、配った円額を足すと元の費用に戻るか確かめます。",
	],
	[
		"partner-items partner-history",
		"Business Partner Line Item（取引先の明細）",
		"請求や入出金を取引先ごとに一件ずつ並べた記録です。同じ金額の請求が二枚あれば、金額以外の手掛かりが要ります。",
		"会社、取引先、日付、参照番号から目的の一行を探しましょう。",
	],
	[
		"payment-dates",
		"Key Date（基準日）",
		"帳簿をどの時点で見るかを決める日です。その後に支払われた請求も、当時は未払いだったかもしれません。",
		"指定の日付で一覧を出し、当時残っていた請求と入金を読みます。",
	],
	[
		"cash-matching wrong-customer correct-customer",
		"Payment Matching（入金の照合）",
		"銀行が知らせた入金と、得意先に出した請求の対応を調べます。振込人、金額、送金通知の参照が手掛かりです。",
		"同額の請求を別の得意先のものと取り違えていないか確かめましょう。",
	],
	[
		"wrong-clearing reset-clearing",
		"Reset Clearing（消込の取消）",
		"誤って結びつけた請求と入金の対応を解き、正しい相手と結び直せるようにします。",
		"先にどの請求がどの入金と組になっているかを調べましょう。",
	],
	[
		"finance-desk",
		"Payment Block（支払保留）",
		"支払ってよいか確認が必要な明細を、支払処理の対象から一時的に外す印です。",
		"請求番号を控え、だれがどんな理由で保留したかを履歴から確かめます。",
	],
	[
		"supplier-advance",
		"Down Payment（前払金）",
		"品物やサービスを受け取る前に仕入先へ払ったお金です。後日の請求に充てた額と、返金された額を別々に追います。",
		"どの支払いが元の前払いに対応するか、参照番号で照合しましょう。",
	],
	[
		"payment-differences",
		"Cash Discount（支払割引）",
		"約束の期日内に払うと代金の一部を差し引ける条件です。請求額と入金額の差に根拠があるかを判断します。",
		"請求の条件と実際の入金日を見て、適用する率を選びます。",
	],
	[
		"payment-run payment-review",
		"Payment Proposal（支払提案）",
		"支払ってよい請求を条件で選び、候補と金額を示す一覧です。候補に載った段階と、銀行でお金が動いた段階を区別します。",
		"対象の仕入先と期日を確かめ、提案・支払・銀行引落の記録を順に追います。",
	],
	[
		"dunning",
		"Dunning（督促）",
		"支払期限を過ぎた請求を調べ、得意先に支払いを依頼する仕事です。入金済みか、通知を保留する事情があるかも確認します。",
		"期限と基準日を比べ、どの請求に通知が作られたかを調べましょう。",
	],
	[
		"bank bank-items bank-file-books",
		"Bank Statement（銀行明細）",
		"銀行が記録した、ある口座の入出金と残高の明細です。会社が先に記帳した額と照らし合わせます。",
		"同じ金額が二件あるときは入出金の向きと銀行参照を見ましょう。",
	],
	[
		"transfer-evidence",
		"Bank Transfer（銀行振替）",
		"一つの口座から別の口座へ資金を移すことです。送り手の引落と受け手の着金は、それぞれの銀行記録で確かめます。",
		"二つの会社を順に開き、同じ振替参照と金額があるかを調べます。",
	],
	[
		"pool-return",
		"Principal Repayment（元本返済）",
		"借りたお金の元の額を返すことです。額が同じ別の貸借があれば、どの契約への返済かを特定します。",
		"返済通知の参照番号から元の貸借に戻ってみましょう。",
	],
	[
		"pool-interest-desk pool-interest",
		"Interest Accrual（利息計上）",
		"貸し借りの期間に応じて生じた利息を記録します。利息が発生した日と、実際に利息を払った日は分けて考えます。",
		"元本・利率・対象期間を控え、どの日までを計算に入れるかを確かめます。",
	],
	[
		"basis",
		"Payment Run Recovery（支払処理の復旧）",
		"支払処理の途中で止まったときは、会社の帳簿と銀行側の受付を別々に確認します。先に送金が受け付けられていれば、同じ送金を繰り返すおそれがあります。",
		"まず、保存済みの帳簿にどこまで記録があるかを確かめます。",
	],
	[
		"abap",
		"ABAP SQL（ABAP のデータ照会）",
		"ABAP は SAP の業務プログラムに使われる言語です。ABAP SQL でテーブルから必要な列と行を選べます。",
		"まずどの会社の、どの勘定の行が必要かを決めます。条件に渡す値の場所を探しましょう。",
	],
	[
		"program",
		"Program（プログラム）",
		"入力から結果を得る手順を、コンピューターが実行できる形で書いたものです。ここでは短い式で証憑の金額を検算します。",
		"一件の計算を手で試し、別の金額を入れても同じ規則で計算できる式にしましょう。",
	],
];
function stationFoundation(t) {
	const shared = relatedGuideSubjects.find(([ids]) =>
		ids.split(" ").includes(t.id),
	);
	if (shared) return shared.slice(1);
	const index = guideRoutes.findIndex(([, ids]) =>
		ids.split(" ").includes(t.id),
	);
	return guideSubjects[t.id] || guideFoundations[index] || guideFoundations[1];
}
function guidePrimer(root, t, expanded) {
	const [name, meaning, task] = stationFoundation(t);
	const panel = element("details", "");
	panel.className = "guide-primer";
	panel.open = expanded;
	panel.append(element("summary", "そもそも「" + name + "」とは？"));
	for (const text of [meaning, task]) {
		const p = element("p", text);
		linkTerms(p);
		panel.append(p);
	}
	root.append(panel);
}
function firstFactoryOrder() {
	const scene = element("details", "");
	scene.append(
		element("summary", "そもそも ERP って何？　車輪が届くまで"),
		element(
			"p",
			"「車輪はもう届いた？」と組立担当から聞かれました。購買の人は頼んだ数を、倉庫の人は受け取った数を記録します。二人の記録を同じ注文番号でたどってみましょう。",
		),
	);
	const choices = element("div", "");
	choices.className = "guide-actions";
	const reply = element("section", "");
	reply.setAttribute("aria-live", "polite");
	const events = book.cases["month-one"].events;
	for (const [day, label] of [
		["2026-04-02", "4月2日　注文した日を見る"],
		["2026-04-04", "4月4日　荷受けした日を見る"],
	]) {
		addButton(choices, label, () => {
			const db = openLedger(events);
			try {
				const row = reportRows(db, day, "purchases").find(
					(order) => order.po === "PW",
				);
				reply.replaceChildren(
					element("h3", day + "　注文番号 " + row.po),
					element(
						"p",
						"頼んだ車輪　" +
							row.ordered +
							" 個　／　受け取った車輪　" +
							row.received +
							" 個",
					),
					element(
						"p",
						Number(row.received) === 0
							? "購買からの返事は「注文しました」。この日までに倉庫で受け取った記録はありません。次は、荷受けした日を見てください。"
							: "倉庫からの返事は「受け取りました」。経理でも同じ注文を開けば、届いた数と請求書に載った数（" +
									row.invoiced +
									" 個）を照らし合わせられます。こうして部署をまたいで仕事の記録をつなぐ仕組みを ERP と呼びます。",
					),
				);
				if (Number(row.received) > 0)
					reply.append(
						termLink(
							"ERP の英語名と用例を読む",
							"enterprise-resource-planning",
						),
					);
			} finally {
				db.free();
			}
		});
	}
	scene.append(choices, reply);
	addButton(scene, "この工場でひと月働いてみる", () =>
		startGuidedWork(trackMap.get("month-one")),
	);
	return scene;
}
function companyScreenLink(label, code) {
	const link = element("a", label);
	const url = new URL(location.href);
	url.search = new URLSearchParams({ tcode: code }).toString();
	url.hash = "";
	link.href = url.href;
	link.target = "_blank";
	link.rel = "noopener";
	return link;
}
// Let a first-time operator follow a help-desk note into the same SM37 monitor as the workbench.
function firstJobInquiry() {
	const scene = element("details", "");
	const run = basisLogbook(saved.seed).runs.find((r) => r.name === "MM_PRINT");
	scene.append(
		element("summary", "SM37 って何？　倉庫からの問い合わせ"),
		element(
			"p",
			"倉庫から「昨夜の入庫一覧は出力されましたか」と電話が来ました。運用担当の手元には、どの画面で、どの処理を探すかを書いたメモがあります。",
		),
		element(
			"blockquote",
			"画面　SM37（ジョブ実行一覧）　／　仕事の名前　" +
				run.name +
				"　／　今回の実行番号　" +
				run.count,
		),
	);
	const form = element("form", "");
	form.className = "guide-actions";
	const input = element("input", "");
	input.autocomplete = "off";
	input.spellcheck = false;
	const open = element("button", "画面を開く");
	open.type = "submit";
	form.append(glossaryField("メモの画面コード", input), open);
	const lookup = element("div", "");
	const feedback = element("p", "");
	feedback.setAttribute("role", "status");
	scene.append(form, feedback, lookup);
	form.onsubmit = (e) => {
		e.preventDefault();
		const code = canon(input.value).replace(/^\/N/, "");
		lookup.replaceChildren();
		if (code !== "SM37") {
			feedback.textContent =
				code === run.count || code === run.name
					? "それは一覧の中で仕事を探すときに使います。まずメモの「画面」の欄を入力しましょう。"
					: "メモの「画面」にある SM37 を入力すると、システムが実行した仕事の一覧を開けます。";
			input.select();
			return;
		}
		feedback.textContent =
			"一覧が開きました。メモの実行番号を検索し、該当する行を Enter で開いてください。ジョブログの最後に、何の入庫一覧を出したかが書いてあります。";
		const monitor = element("div", "");
		lookup.append(monitor);
		showJobMonitor(monitor, basisLogbook(saved.seed).runs);
		const answer = element("form", "");
		answer.className = "guide-actions";
		const ref = element("input", "");
		ref.autocomplete = "off";
		const send = element("button", "倉庫に返事をする");
		send.type = "submit";
		answer.append(glossaryField("出力した入庫一覧の参照番号", ref), send);
		const reply = element("p", "");
		reply.setAttribute("role", "status");
		lookup.append(answer, reply);
		answer.onsubmit = (event) => {
			event.preventDefault();
			if (
				!monitor.querySelector(
					'details[data-job-count="' + run.count + '"][open]',
				)
			)
				reply.textContent =
					"メモと同じ実行番号の行を開きましょう。「ジョブログ」で、その一回に起きたことを順に読めます。";
			else if (canon(ref.value) !== run.reference)
				reply.textContent =
					"最後の行で「入庫一覧の出力終了」のすぐ前を見てください。そこに倉庫が知りたい参照番号があります。";
			else {
				reply.textContent =
					"倉庫への返事　「" +
					run.reference +
					" の入庫一覧は " +
					run.log.at(-1)[0] +
					" に出力を終えました」。SM37 で一覧を開き、仕事の名前と実行番号で一回分を選び、そのログから回答できました。";
				reply.append(
					" ",
					companyScreenLink("通常業務の SM37 で自分でも探す（別タブ）", "SM37"),
				);
			}
		};
		monitor.querySelector('input[type="search"]').focus();
	};
	return scene;
}
function guideWelcome(root) {
	const heading = element("h2", "初めての方へ");
	heading.tabIndex = -1;
	heading.id = "guide-welcome";
	root.append(
		heading,
		element(
			"p",
			"ここは自転車を組み立てる架空の工場です。経理の人は、お金がいつ、いくら動いたかを帳簿に残します。運用の人は、その帳簿を使う仕組みの面倒を見ます。まずは工場を見学するか、気になる席に座ってみてください。",
		),
		firstFactoryOrder(),
		element("h3", "経理の席で、銀行からの通知を読む"),
		element(
			"p",
			"あなたは工場に配属されたばかりです。今朝、銀行から「手数料として600円を引き落としました」という通知が届きました。工場の預金はどう動いたでしょう。",
		),
	);
	const choices = element("div", "");
	choices.className = "guide-actions";
	const result = element("p", "");
	result.setAttribute("role", "status");
	const start = addButton(root, "銀行通知を見て仕訳を作る", () => {
		const title = $("wb-title");
		title.tabIndex = -1;
		title.focus();
	});
	for (const [choice, explanation] of [
		[
			"600円減った",
			"その通りです。預金が600円減り、手数料という費用が600円発生しました。この二つを一枚に記録するのが仕訳です。次は通知を見ながら一枚作りましょう。",
		],
		[
			"600円増えた",
			"銀行が工場の口座から引き落としました。通帳を見る工場の立場で、もう一度選んでみましょう。",
		],
		[
			"まだ分からない",
			"口座に1,000円あったとします。そこから600円を払うと、残りは400円です。最初の金額と比べてみましょう。",
		],
	])
		addButton(choices, choice, () => {
			result.textContent = explanation;
		});
	root.insertBefore(choices, start);
	root.insertBefore(result, start);
	const shift = element("details", "");
	shift.append(element("summary", "運用の席で、朝の帳票を探す"));
	shift.append(
		element(
			"p",
			"経理から「今朝届くはずの預金の一覧が見当たりません」と電話がありました。この一覧のように、記録した数字を読みやすくまとめたものを帳票と呼びます。あなたは当直の運用担当です。何から確かめますか。",
		),
	);
	const shiftChoices = element("div", "");
	shiftChoices.className = "guide-actions";
	const reply = element("p", "");
	reply.setAttribute("role", "status");
	addButton(shiftChoices, "予定していた処理の記録を見る", () => {
		reply.textContent =
			"実行の記録には、処理の開始時刻と、どこまで進んだかが残ります。その記録をログと呼びます。次の実習では前の晩から当直に入り、自分で予約した帳票を翌朝のログから探します。";
	});
	addButton(shiftChoices, "すぐに同じ帳票をもう一枚作る", () => {
		reply.textContent =
			"最初の一枚は、すでにできていて届け先で見つからないだけかもしれません。昨夜予約した処理がどこまで進んだか、まず実行の記録を開いてみましょう。";
	});
	shift.append(shiftChoices, reply);
	addButton(shift, "前の晩から当直を体験する", () =>
		startGuidedWork(trackMap.get("job-scheduling")),
	);
	root.append(shift, firstJobInquiry());
	const terms = element("details", "");
	terms.append(element("summary", "ERP・SAP・FI・BASIS って何？"));
	const list = element("dl", "");
	for (const [term, meaning] of [
		[
			"ERP",
			"会社の購買、製造、販売、会計などの記録を互いに結びつける仕組みです。たとえば倉庫で材料を受け取ると、その記録を経理でも使えます。",
		],
		[
			"SAP S/4HANA",
			"SAP 社の ERP 製品です。この教材では架空の工場のデータを使い、仕事の手順を練習できます。",
		],
		[
			"Financial Accounting（FI、財務会計）",
			"会社の取引を記録して、会社が何を持ち、いくら借り、どれだけ利益を上げたかを示す仕事です。",
		],
		[
			"BASIS（技術運用）",
			"経理や倉庫の人がシステムを使えるように、稼働状況や処理の記録を調べ、障害に対応する仕事です。",
		],
		[
			"Transaction Code（取引コード）と SAP Fiori",
			"SAP GUI では FB01 のような短いコードで業務画面を開けます。SAP Fiori では担当業務のアプリを選んで開きます。この教材の検索欄ではコードもアプリ名も使えます。",
		],
	]) {
		const title = element("dt", term);
		if (term === "ERP")
			title.replaceChildren(termLink(term, "enterprise-resource-planning"));
		list.append(title, element("dd", meaning));
	}
	terms.append(list);
	root.append(terms);
}

function guidedGroups() {
	const covered = new Set();
	const groups = guideRoutes.map(([name, ids]) => {
		const stations = ids.split(" ").map((id) => trackMap.get(id));
		for (const t of stations) covered.add(t.id);
		return { name, stations };
	});
	const other = tracks.filter(
		(t) => [postings, assignments].includes(t.group) && !covered.has(t.id),
	);
	if (other.length) groups.push({ name: "その他の実務", stations: other });
	return groups;
}
function nextGuidedWork(id) {
	const group = guidedGroups().find((g) => g.stations.some((t) => t.id === id));
	if (!group) return null;
	const following = group.stations.slice(
		group.stations.findIndex((t) => t.id === id) + 1,
	);
	return following.find((t) => progress(t) < t.steps.length);
}
function startGuidedWork(t) {
	if (busy || companyPosting || !refreshBook()) return;
	leavePractice();
	guidedShift = true;
	guideSelection.last = t.id;
	const url = new URL(location.href);
	url.searchParams.set("mode", "guide");
	url.searchParams.set("station", t.id);
	history.replaceState(null, "", url);
	beginTrack(t);
}
function showGuidedDirectory() {
	openWorkbench("guide");
	$("guide-search").focus();
}
function drawGuidedDirectory() {
	const root = $("guide-directory");
	root.replaceChildren();
	const title = element("h2", "業務別ガイド");
	title.id = "guide-title";
	const intro = element(
		"p",
		"別の仕事を体験したいときは、業務名・取引コード・Fiori アプリ名で探せます。実習の続きは当直手帳に保存されます。",
	);
	const query = element("input", "");
	query.type = "search";
	query.id = "guide-search";
	query.value = guideSelection.query;
	query.placeholder = "例　車輪、SM37、F0691";
	const category = element("select", "");
	category.setAttribute("aria-label", "分野");
	const groups = guidedGroups();
	category.add(new Option("おすすめの入口", ""));
	for (const g of groups) category.add(new Option(g.name, g.name));
	category.add(new Option("全業務", "all"));
	category.value = guideSelection.group;
	const filters = element("div", "");
	filters.className = "guide-filters";
	filters.append(
		glossaryField("業務を検索", query),
		glossaryField("分野", category),
	);
	const count = element("p", ""),
		routes = element("div", "");
	count.setAttribute("role", "status");
	routes.className = "guide-choices";
	guideWelcome(root);
	root.append(title, intro, filters, count, routes);
	const norm = (s) => s.normalize("NFKC").toLowerCase().trim();
	const apps = new Map(
		book.dictionary.apps.map((a) => [a.key.toUpperCase(), a]),
	);
	function search() {
		guideSelection.query = query.value;
		guideSelection.group = category.value;
		routes.replaceChildren();
		const word = norm(query.value);
		const picks = [];
		for (const group of groups) {
			if (
				category.value &&
				category.value !== "all" &&
				category.value !== group.name
			)
				continue;
			for (const t of group.stations) {
				const codes = (guideCodes[t.id] || "").split(" ").filter(Boolean);
				const appNames = codes.flatMap((code) => [
					apps.get(code)?.english,
					apps.get(code)?.japanese,
				]);
				const scope = [
					group.name,
					t.title,
					t.intro,
					...codes,
					...appNames,
					...t.steps.map((s) =>
						[s.title, s.brief, s.guideEvent?.verb].join(" "),
					),
				].join(" ");
				if (word && !norm(scope).includes(word)) continue;
				if (
					!word &&
					!category.value &&
					!firstGuideJobs.includes(t.id) &&
					t.id !== guideSelection.last &&
					t.id !== saved.last
				)
					continue;
				picks.push({ t, codes });
			}
		}
		for (const { t, codes } of picks) {
			const b = addButton(routes, "", () => startGuidedWork(t));
			b.dataset.guideTrack = t.id;
			b.append(
				element("strong", t.title),
				element(
					"small",
					[codes.join(" · "), progress(t) + " / " + t.steps.length + " 手順"]
						.filter(Boolean)
						.join("　"),
				),
			);
		}
		const refs = word
			? book.dictionary.apps.filter((a) =>
					norm([a.key, a.english, a.japanese].join(" ")).includes(word),
				)
			: [];
		count.textContent =
			"実習 " +
			picks.length +
			" 件" +
			(refs.length ? " ／ 対応資料 " + refs.length + " 件" : "");
		for (const app of refs) {
			const b = addButton(
				routes,
				"資料　" + app.key.toUpperCase() + "　" + app.english,
				() => openGlossary("app-" + app.key, b),
			);
			b.className = "guide-reference";
		}
		if (!picks.length && !refs.length)
			routes.append(
				element("p", "「全業務」を選ぶか、業務名を短くして探してください。"),
			);
	}
	query.oninput = search;
	category.onchange = search;
	query.onkeydown = (e) => {
		if (e.key === "ArrowDown" && !e.isComposing) {
			e.preventDefault();
			routes.querySelector("button")?.focus();
		}
	};
	search();
}
const guideEventNotes = {
	capital:
		"出資者から会社の口座にお金が入りました。受け取った額を入力し、試算で「預金」と「資本金」の二行を探しましょう。",
	po: "発注は、仕入先に「この材料をこの数だけ届けてください」と頼むことです。まだ倉庫に品物はありません。試算の入出庫が何行になるか予想してみましょう。",
	receive:
		"品物が倉庫に届きました。発注番号を見て、どの注文に対して何個届いたかを記録します。試算で在庫が増える品目を確認しましょう。",
	bill: "仕入先から請求書が届きました。入庫の記録と金額を対応づけて、仕入先に支払う義務を帳簿に残します。",
	order:
		"製造指図は工場に出す作業の依頼です。これから何台作る予定なのかを記録し、その仕事に使った材料や賃金を後から集めます。",
	issue:
		"倉庫から材料を取り出して組立に使います。試算で、どの材料が倉庫から何個減るかを読んでみましょう。",
	labor: "組立に使った人の仕事を金額に換算し、この製造指図の原価に含めます。",
	finish:
		"組立が終わりました。完成した台数を倉庫へ入れ、販売できる製品として数えます。",
	ship: "製品を得意先に引き渡します。倉庫に残る台数と、出ていった製品の原価に注目しましょう。",
	invoice:
		"得意先に代金を請求します。請求書を出した日と、代金が口座に入った日は別々に記録します。",
	cash: "得意先からお金が入りました。だれからの、いくらの入金かを記録します。",
	clear:
		"請求の記録と入金の記録を結び付けます。どの請求が支払済みになったかを答えるための作業です。",
	close:
		"一か月分の記録がそろったところで期間を締めます。この後の照会では、日付を指定して当月の金額を確かめます。",
};
function renderStepCoach(task) {
	const root = $("step-coach");
	guidePrimer(root, active, record.i === 0);
	if (record.i === 0) root.querySelector("summary").focus();
	root.append(element("h3", "操作ガイド"));
	if (["stms", "transport-organizer", "cash-forecast"].includes(active.id)) {
		const forecast = active.id === "cash-forecast";
		root.append(
			companyScreenLink(
				forecast
					? "自分の会社の資金繰りを調べる（別タブ）"
					: "通常業務で移送依頼を作る（別タブ）",
				forecast ? "F2332" : "SE09",
			),
		);
	}
	if (active.id === "spool-delivery")
		root.append(companyScreenLink("通常業務の SP01 を開く（別タブ）", "SP01"));
	if (!task.guideEvent) {
		const note = element("p", task.notes);
		linkTerms(note);
		root.append(note);
		if (task.example) {
			const demo = element("details", "");
			demo.append(
				element("summary", "入力の見本"),
				element("code", task.example),
			);
			addButton(demo, "入力欄に写して確かめる", () => {
				$("cmd").value = task.example;
				$("cmd").focus();
				$("cmd").select();
			});
			root.append(demo);
		}
		return;
	}
	const ev = task.guideEvent,
		fields = evidenceFields(ev);
	if (guideEventNotes[ev.verb])
		root.append(element("p", guideEventNotes[ev.verb]));
	const code = task.example.split(" ")[0];
	const form = element("form", "");
	form.className = "guide-entry";
	root.append(
		element(
			"p",
			"証憑 " +
				ev.id +
				" を見て下の欄に入力します。試算すると、この操作で生じる仕訳と在庫の増減を先に読めます。",
		),
		form,
	);
	const values = [{ label: "操作コード", value: code }, ...fields].map(
		({ label, value }) => {
			const input = element("input", "");
			input.autocomplete = "off";
			input.spellcheck = false;
			input.required = true;
			if (/^\d+$/.test(value)) input.inputMode = "numeric";
			form.append(glossaryField(label, input));
			return { input, value, label };
		},
	);
	const demo = element("details", "");
	demo.append(element("summary", "入力の見本"), element("code", task.example));
	addButton(demo, "見本を入力欄に写す", () => {
		for (const f of values) f.input.value = f.value;
		output.replaceChildren();
		values[0].input.focus();
	});
	const line = () => values.map((f) => f.input.value.trim()).join(" ");
	const check = () => {
		const [verb, ...extra] = action(values[0].input.value.trim());
		for (const [i, f] of values.entries()) {
			if (
				i === 0
					? extra.length > 0 || verb !== ev.verb
					: canon(f.input.value) !== canon(f.value)
			) {
				output.textContent =
					f.label +
					"を証憑と照合してください。見本の値は " +
					f.value +
					" です。";
				f.input.focus();
				f.input.select();
				return false;
			}
		}
		// Identifier spelling in the ledger is case-sensitive.
		for (const field of values.slice(1)) field.input.value = field.value;
		return true;
	};
	const output = element("div", "");
	output.setAttribute("role", "status");
	output.className = "guide-preview";
	const actions = element("div", "");
	actions.className = "guide-actions";
	addButton(actions, "入力した内容を試算", () => {
		if (!check()) return;
		try {
			const sim = JSON.parse(
				db.change(
					"/api/simulate",
					JSON.stringify([ev.date, ev.id, ev.verb, ...action(line()).slice(1)]),
				),
			);
			const ordinal = sim.entries.columns.indexOf("ordinal");
			sim.entries.rows = sim.entries.rows.filter((row) => row[ordinal]);
			output.replaceChildren(
				element(
					"p",
					"試算　元帳 " +
						sim.entries.rows.length +
						" 行 ／ 入出庫 " +
						sim.movements.rows.length +
						" 行",
				),
			);
			if (sim.entries.rows.length) {
				drawGrid(
					{
						columns: ["勘定", "勘定名", "借方（円）", "貸方（円）"],
						rows: gridRows(sim.entries).map((r) => [
							r.account,
							r.name,
							Math.max(0, Number(r.debit_minus_credit)),
							Math.max(0, -Number(r.debit_minus_credit)),
						]),
					},
					output,
				);
			}
			if (sim.movements.rows.length) drawGrid(sim.movements, output);
		} catch (e) {
			output.textContent = e.message || String(e);
		}
	});
	const submitButton = element("button", "この内容で実行");
	submitButton.type = "submit";
	actions.append(submitButton);
	form.append(demo, actions, output);
	form.oninput = () => output.replaceChildren();
	form.onsubmit = (e) => {
		e.preventDefault();
		if (check()) submit(line());
	};
	if (record.i > 0) values[0].input.focus();
}
