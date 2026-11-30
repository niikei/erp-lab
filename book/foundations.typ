#import "style.typ": *
#import "terms.typ": term
= 勘定の左右から決算を導く <foundations>

机上の銀行通帳には入金と出金が並ぶ。通帳から会社の利益を計算できるだろうか。株主からの一万円も商品の売上代金一万円も、通帳の上では同じ一万円の入金である。そこで、各取引について「どこに価値があるか」と「その変化は何に由来するか」を二つの勘定に分けて記録する。

== 五種類の account

*定義*　ここで考える企業の #term("asset") は、過去の事象により企業が支配する現在の経済的資源である。得意先から代金を受け取る権利は asset の一例である。#term("liability") は、過去の事象から生じた、経済的資源を移転する現在の義務である。#term("equity") を assets から liabilities を差し引いた残余とする。単一時点での合計を $A,L,E$ とすれば $A=L+E$ が成立する。
#link(
  "https://www.ifrs.org/issued-standards/list-of-standards/conceptual-framework/",
)[IFRS Foundation · Conceptual Framework for Financial Reporting]

期首と期末を区別すると、所有者の出資・払戻しによる equity の変化と、事業を営んで得た変化を分けられる。この設例の #term("revenue") は製品の引渡しや役務の提供から生じる収益であり、#term("expense") は売上原価、賃借料、償却費などの費用である。その他の包括利益、配当、税金を捨象する。当期の profit は revenue から expense を引いた値となる。

#matrix(
  ([勘定の種類], [増加を記入する側], [本書の例]),
  (
    ([asset], [debit], [Bank, Trade receivables]),
    ([liability], [credit], [Trade payables]),
    ([equity], [credit], [Share capital]),
    ([revenue], [credit], [Sales revenue]),
    ([expense], [debit], [Cost of goods sold]),
  ),
)

*注意*　debit と credit は記入する側の名前である。どちらが増加かは account の種類に依存する。また Accumulated depreciation は設備の取得価額から差し引くための contra-asset（資産の控除勘定）であり、償却の累計は credit に増える。

== 試算表と損益計算書は何を足すか

*例*　1,000 円を出資し、300 円で仕入れた商品を 500 円で掛け販売した。仕入代金は現金で支払い、販売代金は未回収である。税・他の取引・期首残高は零とする。

#matrix(
  ([取引], [debit／円], [credit／円]),
  (
    ([出資], [Bank 1,000], [Share capital 1,000]),
    ([商品の仕入], [Inventory 300], [Bank 300]),
    ([販売と引渡し], [Trade receivables 500], [Sales revenue 500]),
    ([引渡した商品の原価], [Cost of goods sold 300], [Inventory 300]),
  ),
)

#term("trial-balance") の debit・credit の取引高はいずれも 2,100 円となる。期末の debit balance は Bank 700、Trade receivables 500、Cost of goods sold 300、credit balance は Share capital 1,000、Sales revenue 500 で、どちらも 1,500 円である。取引高の合計と残高の合計が異なるのは、Bank と Inventory の両側に記入があったためである。

#term("income-statement") に集めるのは revenue 500 と expense 300 である。profit は 200 円。#term("balance-sheet") の assets は Bank 700 と Trade receivables 500 の合計 1,200 円であり、出資 1,000 円と累積した profit 200 円との和に等しい。伝票を集計する期間と、残高を観察する一時点を混同してはならない。

== Profit から bank の増減へ

*命題*　時点 0 と 1 で bank を $B$、bank 以外の assets を $X$、liabilities を $L$、所有者からの払込資本を $K$、累積損益を $E$ と表す。各時点で $B+X=L+K+E$、当期 profit を $P=E_1-E_0$ とすれば、
$ Delta B = P + Delta L + Delta K - Delta X. $

*証明*　二つの時点の等式を辺ごとに引き、$Delta X$ を右辺へ移す。□

前例に当てはめると、$200 + 0 + 1000 - 500 = 700$ 円である。販売代金を回収すると bank と receivables の内訳が変わるが、すでに認識した profit は変わらない。この命題は、利益が生じても預金が増えない例を一つずつ列挙する必要をなくす。$X$ の増加が十分大きければよい。

自転車会社の四月に対しては `mise run erp report cycle.db 2026-04-30 cash-bridge` を実行する。profit 50,000 円に GR/IR の増加 216,000 円、出資 300,000 円を加え、receivables の増加 120,000 円、棚卸資産の増加 136,000 円を引くと bank の増加 310,000 円に至る。この照合は二時点の貸借対照表と一期間の損益計算書から従う恒等式である。営業・投資・財務活動別の正式な cash flow statement を作るには、更に取引を現金の用途に従って分類する必要がある。

*問*　期首 bank が 310,000 円の月に、profit が $-1200$ 円、receivables が 120,000 円減少し、liabilities が 216,000 円減少した。他の資産と払込資本は不変である。期末 bank を求めよ。

*解*　bank の変化は $-1200-216000+120000=-97200$ 円で、期末は 212,800 円となる。Lean の `PeriodClose.cash_bridge` は正負いずれの値についても同じ推論を検査する。
