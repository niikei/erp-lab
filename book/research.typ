= Ledger から何が分かるか <research-ledger>

== T-account の二欄

ある customer（得意先）の accounts receivable（売掛金）を記録した ledger（元帳）が二冊ある。一冊には debit（借方）に 10,000 円、credit（貸方）に 6,000 円の記入があり、もう一冊には debit に 4,000 円だけある。どちらの帳簿でも残りは 4,000 円である。ところが「この期間にいくら回収したか」という問いに対する答えは異なりうる。合計を取る演算が何を捨てたかを調べよう。

*定義（account balance／勘定残高）*　一つの通貨で記帳し、期首残高を零とする。一つの account（勘定）について debit の合計を $d$、credit の合計を $c$ とする。本章では金額を円単位で測り、$d,c in NN_0$ とする。符号付きの account balance を $b(d,c) = d-c$ と定める。asset（資産）の debit balance は正、revenue（収益）の credit balance は負になる。報告書に revenue を正の額で示すときには、この符号を反転する。

*命題*　二組の記録 $(d,c)$ と $(d',c')$ が同じ account balance を与えるための必要十分条件は $d+c' = d'+c$ である。

*証明*　$d-c = d'-c'$ の両辺に $c+c'$ を加える。逆に、得られた等式の両辺から $c+c'$ を引けばよい。□

この条件で同値な組をまとめる。和を成分ごとの和と定めると、組 $(d,c)$ の逆元は $(c,d)$ の同値類である。二組を加えると $(d+c,d+c)$ となり、$(0,0)$ と同値になるからである。また、任意の整数 $n$ は $(max(n, 0), max(-n, 0))$ の account balance である。したがって同値類の加法群は整数の加法群と同型である。Ellerman が T-account を差の群として扱った議論の、一通貨における形である。#link("https://arxiv.org/abs/1407.1898")[Ellerman, “On Double-Entry Bookkeeping: The Mathematical Treatment” (2014)]

この同型は金額を一列の整数で表してよい理由を与える。一方、debit、credit それぞれの取引高を載せる trial balance（試算表）を作るには、期間中の記入から両側を改めて集計する必要がある。期首と期末の account balance だけから期間取引高は求まらない。

== Posting と reversal

account の有限集合を $A$ とする。journal entry（仕訳伝票）$J$ の各 line item（明細）は、account $a in A$ と符号付き金額 $z in ZZ$ の組である。同じ $J$ に同じ account が数回現れてもよい。$a$ に属する line item だけを足した値を $v_a (J)$、全 account にわたるその列を $v(J) in ZZ^A$ と書く。$sigma(v) = sum_(a in A) v_a$ とすれば、$J$ の debit と credit が釣り合う条件は $sigma(v(J)) = 0$ である。

*命題*　debit と credit が釣り合った ledger に同じ条件を満たす journal entry を posting（転記）しても、その釣合いは保たれる。

*証明*　ledger の残高ベクトルを $x$ とすると、posting 後は $x+v(J)$ である。有限和の加法性により $sigma(x+v(J))=sigma(x)+sigma(v(J))=0$。□

*定義（reversal／反対仕訳）*　本章では、原 journal entry の各 line item について account と金額の絶対値を保ち、debit と credit を入れ替えた journal entry を $R(J)$ とする。

*命題*　$J$ と $R(J)$ をともに含む期間について、両者が各 account に与える純増減は零である。

*証明*　各 account の対応する line item が $z$ と $-z$ の対をなすので、$v_a (R(J))=-v_a (J)$ がすべての $a$ について成り立つ。任意の期首残高に両者を加えればもとの額に戻る。この等式の導出には $J$ の科目の正しさも、debit と credit の釣合いも仮定していない。実際に記帳する際には、posting の妥当性を別途検査する。□

11 月に posting し 12 月に取り消した取引を考える。11 月 30 日時点の集計には $J$ だけが入り、12 月の増減には $R(J)$ だけが入る。$R(J)$ に $J$ の番号を持たせれば、どちらの期間を照会しても経緯をたどれる。Square の Strzałkowski は決済台帳 Books について、記帳済みの journal entry を保持し、誤りの訂正を追加の記入として保存する一方、利用する balance は取引時に更新すると報告している。この区別から、残高をキャッシュする場合にも、訂正前の事実を読むための line item が必要な理由が分かる。#link("https://developer.squareup.com/blog/books-an-immutable-double-entry-accounting-database-service/")[Strzałkowski, “Books, an immutable double-entry accounting database service” (2019)]

ERPNext の取消処理も、もとの debit、credit を別々に読み、reversal では両者を交換する。company currency（会社通貨）の欄のほか、account currency（勘定通貨）と transaction currency（取引通貨）の欄にも同じ操作を行う。複数通貨を導入するなら、金額の対がどの通貨を単位とするかまで一致させなければ、上の証明を適用できない。#link("https://github.com/frappe/erpnext/blob/9bab8ce692fe3e63094e61a65f9ea0fefd0c0095/erpnext/accounts/general_ledger.py#L795-L814")[ERPNext v15 系の取消処理、固定版]

== Invoice と payment の対応

*定義（payment allocation／入金の充当）*　一つの payment（入金）のうち特定の invoice（請求）に充てる金額を定めることをいう。invoice $i$ の額面を $F_i$、payment $j$ の金額を $P_j$、invoice $i$ へのその充当額を $x_(i j)$ とする。値引・差損益・前受金からの振替を含まない、一通貨・一 customer の例に限る。このとき、
$ x_(i j) >= 0, quad sum_j x_(i j) <= F_i, quad sum_i x_(i j) <= P_j. $
invoice ごとの未収額は $F_i - sum_j x_(i j)$、payment ごとの未充当額は $P_j - sum_i x_(i j)$ である。他に journal entry がなければ、未収額の総計と未充当額の総計の差が、この customer の accounts receivable の残高になる。

*反例*　同じ customer に 10,000 円の invoice A、B を発行し、6,000 円の payment を受けた。入金通知には「A の一部」とある。A に充てたときの invoice 別未収額は $(4000, 10000)$、B に充てたときは $(10000, 4000)$ である。いずれも bank account（普通預金）が 6,000 円増え、accounts receivable の残高は 14,000 円となる。すべての account balance を精査しても、どちらに充てたかは決まらない。誤りの判定には入金通知と allocation の記録の照合が要る。

*系*　この例の accounts receivable の残高だけを引数に取り、常に正しく充当先を返す関数は存在しない。

*証明*　そのような関数 $f$ があれば、$f(14000)$ は A と B の両方に等しくなければならない。A と B は異なる invoice である。□

*実装を読む*　Odoo の partial reconcile は、debit と credit の二つの line item への参照に金額を結び付ける。company currency での額に加えて、両 line item の通貨ごとの金額欄もある。ERPNext の Payment Ledger Entry は account、party（取引先）、voucher（伝票）と相手 voucher それぞれの種別・番号、金額を持つ。前者ではどの line item 同士を結んだか、後者ではどの voucher がどの voucher を指すかを読むことができる。これらを比較すると、残高に加えて少なくとも allocation の両端と金額を保存する理由が分かる。月末時点の督促一覧を再生するには、allocation とその訂正がいつ有効になったかも要る。#link("https://github.com/odoo/odoo/blob/9dd6183d28bd2c02147fca355cdf762cca00cd98/addons/account/models/account_partial_reconcile.py#L14-L68")[Odoo 19.0 系の消込モデル、固定版] ／ #link("https://github.com/frappe/erpnext/blob/9bab8ce692fe3e63094e61a65f9ea0fefd0c0095/erpnext/accounts/doctype/payment_ledger_entry/payment_ledger_entry.json#L30-L124")[ERPNext v15 系の入出金台帳、固定版]

== 個数と金額をつなぐ

フレームキットを 1 組、車輪を 2 個使って自転車を 1 台組み立てる。必要数量を列 $b=(1,2)$、部品単価を列 $p=(12000,3000)$ と書く。単価の単位は順に「円／組」「円／個」である。$b$ の各成分に対応する単価を掛けてから足した $p dot b = 18000$ は一台当たりの材料費を与える。フレーム 1 組と車輪 2 個をそのまま足した数 3 には、この原価計算で用いる単位はない。

McCarthy の resource–event–agent model は economic resource（経済的資源）、economic event（経済事象）、economic agent（経済主体）の三種類とその関係を共有データに表現する。goods receipt（入庫）を例にとれば、何が何個届き、どの supplier（仕入先）から受け取ったかという問いと、それを何円で認識したかという問いが同じ受領を指す。この視点を製造に移すと、goods issue（出庫）の通貨額だけから「車輪を一個余計に使ったか」を推測する不都合が分かる。数量・品目・production order（製造指図）と posting を結び付けておけば、材料差異を現物から調べられる。この対応は本書の設計上の読み方である。#link("https://doi.org/10.2308/TAR-4487748")[McCarthy, “The REA Accounting Model,” The Accounting Review 57 (1982), 554–578]　／　#link("https://home.business.utah.edu/actme/7410/McCarthy-82.pdf")[論文全文]

投入台数を $s$、完成台数を $f$、販売台数を $q$ とし、$0 <= q <= f <= s$ とする。期首在庫はなく、仕損も生じないものとする。本例では、材料費 18,000 円と組立賃金 2,000 円を投入した時点で、対象各台に等額の原価 $u=20000$ が集計される。完成認定は別の時点に行う。したがって認定待ちの自転車にも全額の原価が載っている。

*命題*　この条件で、投入原価は work in process（仕掛品）、finished goods（製品）、cost of goods sold（売上原価）に次のように分かれる。
$ s u = (s-f)u + (f-q)u + q u. $
第一項は認定待ち、第二項は完成後未販売、第三項は販売済みの台数に、それぞれ単価を掛けたものである。証明は右辺を展開すれば得られる。

*計算*　12 台分を受領して 10 台分を投入し、8 台を完成認定して 5 台を販売した。raw materials（材料）には 2 台分、36,000 円が残る。投入した 200,000 円の内訳はwork in process 40,000 円、finished goods 60,000 円、cost of goods sold 100,000 円である。別経路でも検算できる。受入材料 216,000 円と支払賃金 20,000 円の合計は 236,000 円であり、これは上記の四額の和に等しい。

*仮定を変える*　完成済み 8 台だけに 2,000 円ずつ、残る 2 台には 1,000 円ずつの加工費がかかったとする。他の数値は不変とする。この場合の work in process は $2 times (18000+1000)=38000$ 円となる。work in process の個数を数えただけでは、その加工進捗と投入済原価は分からない。Odoo の manufacturing order（製造指図）の資料には bill of materials（部品表）を用いる予想原価と実際の消費・作業に基づく原価の区別があり、ERPNext の製造処理にも工程の実績額・完成数量や予定額・予定数量から単位当たりの作業原価を求める経路がある。これらの区別が必要になるのは、上の等額投入の仮定を外した場合である。#link("https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/basic_setup/mo_costs.html")[Odoo 19.0, Manufacturing order costs] ／ #link("https://github.com/frappe/erpnext/blob/9bab8ce692fe3e63094e61a65f9ea0fefd0c0095/erpnext/stock/doctype/stock_entry/stock_entry.py#L4760-L4787")[ERPNext の工程原価計算、固定版]

== 証明を再現する

リポジトリ直下で `mise run proof` を実行する。Lean の入力は `proof/Journal.lean` である。整数は任意精度とし、一つの元帳の金額には共通の単位を仮定した。

#table(
  columns: (1.1fr, 1.7fr),
  align: (left, left),
  table.header([命題名], [検査した性質]),
  [`same_balance_iff_cross_sum`], [debit と credit の差額が一致する条件。],
  [`posting_preserves_balance`],
  [posting 後も debit と credit が釣り合うこと。],

  [`reversal_restores_account`],
  [任意の account で原記入と reversal が相殺すること。],

  [`no_match_decoder`],
  [どちらの invoice への payment かを総額から常に復元する関数の非存在。],

  [`stage_cost_conservation`], [均一投入原価の三段階への分解式。],
)

reversal の命題では、journal entry の番号、日付、DB の取引境界を変数に含めていない。したがって、この証明だけでは、障害時の二重転記や締め済み期間への記入について結論は出ない。これらは永続化した帳簿を再度開く検査で扱う。また、三段階を表す恒等式は任意の整数で成り立つ。各項を inventory（棚卸資産）や cost of goods sold と読むには、数量の不等式と原価の仮定が別に要る。

== 演習

*問一*　debit の合計 25,000 円、credit の合計 18,000 円の account について、残高を変えずに credit の合計をちょうど 30,000 円にするには、両側へそれぞれいくら加えればよいか。この操作は資金を回収したことの証拠になるか。

*問二*　同じ customer の二つの 10,000 円の invoice へ、6,000 円の payment を円単位で任意に分割してすべて充当できるとする。総残高 14,000 円と整合する充当は何通りか。

*問三*　12 台分を受領し 10 台分を払い出した。完成認定をもう一台行って完成台数を 9 台にすると、販売台数 5 台のもとで、どの二項がいくら動くか。認定時点で利益が動くか。

*解答*　一、credit に 12,000 円を加えるので、debit にも 12,000 円を加える。両側の合計だけでは相手 account も取引内容も定まらない。二、A への額を $k$ 円とすれば B への額は $6000-k$ 円で、$k$ は 0 から 6,000 までの整数である。よって 6,001 通り。三、work in process が 20,000 円減り、finished goods が同額増える。revenue と cost of goods sold は変わらず、本例の利益は動かない。
