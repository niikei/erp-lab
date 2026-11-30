#import "terms.typ": term
#import "style.typ": matrix
= 移行する帳簿を照合する <cutover-lab>

== 合計は一致するが期日が違う <case-cutover-items>

三月三十一日の業務終了をもって、旧帳簿から新帳簿へ切り替えることにした。四月七日の演習時点で、新帳簿にはすでに四月の支払がある。経理担当が引き渡したのは三月末の試算表と、未消込明細の控えである。移行を受け入れる根拠を、三月末までの資料だけから構成せよ。

旧帳簿の金額は debit balance と credit balance の二欄、新帳簿の金額は借方を正とする円額である。旧帳簿は残高零の G/L 勘定を省略した。取引先・伝票の番号体系も異なる。そこで金額を $d-c$ にそろえ、項目の意味を変えずに旧コードから新コードへの #term("value-mapping") を施す。次表で HILL の二件の請求は、金額だけでは区別できない。

#matrix(
  ([旧番号], [証憑], [取引先], [符号付金額], [期日]),
  (
    ([L-341], [S-1001], [HILL], [20,000], [4月5日]),
    ([L-347], [S-1002], [HILL], [20,000], [4月25日]),
    ([L-359], [S-1003], [PINE], [8,000], [4月30日]),
    ([L-372], [V-77], [RIM], [−35,000], [4月7日]),
    ([L-379], [V-81], [TOOL], [−5,000], [4月28日]),
    ([L-388], [入金], [HILL], [−7,000], [—]),
  ),
)
HILL の open items は三件で33,000円。AR 全体では41,000円、AP 全体では貸方40,000円である。入金の一件には約定の期日がない。空欄は金額零や月末日とは別の値として比較する。

*定義.*　旧帳簿の明細集合を $I$、新帳簿の明細集合を $J$ とする。両方とも基準日の終わりに未消込のものに限る。本例の伝票対応表は一対一写像 $f:I arrow.r J$ の候補である。項目 $i$ の照合値 $v(i)$ を、勘定、取引先、符号付金額、証憑日、証憑番号、期日の六成分とする。移行受入には対象集合の一致と、各 $i$ についての $v(i)=v(f(i))$ を要求する。この式の左辺には旧マスタコードの変換を含む。

*命題.*　明細単位の一致からは、取引先別の件数と金額の一致が従う。逆向きは成り立たない。

*証明.*　勘定と取引先を固定すれば、全単射 $f$ は該当する部分集合の全単射に制限される。件数は等しく、同額の項を足すのでその総和も等しい。逆に L-341 と L-347 の対応先だけを交換しても HILL の三件33,000円は動かない。一方 S-1001 の期日は四月五日であり、S-1002 の期日と異なる。□

== 照合票と受入判断

リポジトリ直下で実行する。Rust の `cutover-export` は一つの読み取り transaction 内で基準日までの元帳残高と未消込明細を取り出す。照合プログラムはこの出力を DuckDB で旧資料に外部結合する。旧側だけにある明細、新側だけにある明細も照合票に残す。

```sh
mise run erp init cutover.db
mise run erp run cutover.db cases/cutover.erp
mise run erp cutover-export cutover.db 2026-03-31
mise exec -- python3 migration/reconcile.py cutover.db migration/legacy.json migration/review-mapping.json
mise exec -- python3 migration/reconcile.py cutover.db migration/legacy.json migration/mapping.json
```

*第一の照合票.*　最初の対応表では旧資料内の整合、G/L 残高、取引先別件数・金額が一致する。明細の六欄に差が出る。A-R1 と A-R2 の証憑日、番号、期日がそれぞれ交差している。たとえば A-R1 に割り当てた旧資料の期日は四月二十五日だが、実伝票 A-R1 の期日は四月五日である。原票 S-1001 と S-1002 を確認し、対応表を直す。この差異のために金銭を転記すると、すでに正しい勘定残高を損なう。

*第二の照合票.*　修正後は三月末の六明細について存在と六属性、計42欄が一致する。当日残高零の G/L 勘定も調べる。終了値は一致時0、比較差異があるとき1、資料形式・会社・通貨等が適合せず比較を開始できないとき2である。翌月の支払後にも同じ三月末照合票を再現できる。

*SAP での照会.*　Public Edition の F3473（Migrate Your Data – Migration Cockpit）では migration project で対象の migration object を選び、値の対応付け、simulation、移行結果を調べる。FI の初期移行では AP・AR の open items と G/L の残高に別々の対象がある。SAP の例では AP・AR の初期相手勘定にそれぞれ39915000・39914000を使う。勘定残高と補助元帳を二重に載せないよう、基準日と移行相手勘定の消込を確かめる。ERP Lab の演習用残高は通常の取引で作成したものである。F3473 や移行伝票の生成を再現する範囲は含めず、移行後に経理が引き受ける照合を実装した。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/d5699934e7004d048c4801b552f3b013/121b34742a904d10bca907bbf2fd5617.html")[SAP · Migrate Your Data] ／ #link("https://help.sap.com/docs/DATAMIG_S4HANA/0a51c1b7a2e14c1ab54ff8115ff110a1/af8751b510ca4550aeb1ed503eafa50e.html")[SAP · Posting Logic During Migration]

*引継ぎ.*　FI 担当は整合した帳票と原票の組を保管する。運用担当は抽出時刻、対象会社・元帳・通貨、基準日、使用した対応表の版を添える。シミュレーションの正常終了と、業務上の一致を確認した記録は、それぞれ引き渡す。#link(<symptom-cutover-items>)[症状索引へ]
