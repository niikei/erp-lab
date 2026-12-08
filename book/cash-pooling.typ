#import "terms.typ": term
#import "style.typ": matrix

#pagebreak(weak: true)
== 工場の余資を親会社へ集める <case-pool-statement>

*定義.*　#term("cash-pooling") とは、複数口座の流動性を一体として管理する取決めをいう。#term("physical-cash-pooling") では口座間を資金が移る。#term("notional-pooling") では銀行が利息計算上の残高を集約する。後者で利息を計算しただけなら、各社の銀行明細に元本の振替は生じない。#link("https://www.business.hsbc.com/en-gb/products/liquidity-and-investments")[HSBC, Liquidity and Investments]

十月三十日、工場子会社の預金は100,000円、親会社の預金は30,000円であった。工場は材料代に備えて20,000円を手元に残す。親会社が資金を借り、双方の銀行が同日に振替を記帳する契約とする。既存の貸借、利息、手数料はこの例にはない。

*命題.*　子口座の残高を $B$、目標を $T$ とする。双方向の振替を許し、限度額や資金不足がなければ、子から親への符号付き振替額は $s=B-T$ である。実行後の二口座の残高は $(B-s,H+s)$ であるから、二社の預金総額 $B+H$ は保存される。$T=0$ の場合を zero balancing という。$B<T$ ならば逆方向の補填を要する。一方向の契約では逆方向の指図を作れない。

#matrix(
  ([帳簿], [Debit], [Credit]),
  (
    ([工場子会社], [Due from parent　80,000], [Bank　80,000]),
    ([親会社], [Bank　80,000], [Due to subsidiary　80,000]),
  ),
)
工場の単体帳簿には貸付金が残る。親会社の単体帳簿には借入金が残る。連結時に同一契約の債権と債務を相殺消去すると預金130,000円が残る。売上も費用も生じない。同一法人の二口座間の直接振替なら相手勘定も自社の預金である。借入金を後日返済する場合は既存債務を取り崩す。

*照合.*　十月三十一日、共通参照 SW-31 の出金80,000円と入金80,000円が届いた。価値日、通貨、双方の口座、参照番号を照合し、各法人で一件ずつ記帳する。片側の通知しか届いていない時点では、指図の状況と反対側の銀行明細を照会する。同額という一条件では、一つの振替の両端とは決まらない。

```sh
mise run erp init pool-plant.db
mise run erp init pool-parent.db
mise run erp post pool-plant.db 2026-10-30 OPEN capital 100000
mise run erp post pool-parent.db 2026-10-30 OPEN capital 30000
mise run erp post pool-plant.db 2026-10-31 S pool-lend HQ SW-31 80000
mise run erp post pool-parent.db 2026-10-31 H pool-borrow PLANT SW-31 80000
mise run erp account pool-plant.db 2026-10-31 1160
mise run erp account pool-parent.db 2026-10-31 2160
```

*利息の例.*　別の notional pool に 900,000 円と −535,000 円の残高がある。契約が正味の正残高に単利年率 1%、日数計算を Actual/365 Fixed と定めたとき、一日の受取利息は $(900000-535000) times 0.01 / 365 = 10$ 円である。この計算による元本の増減はゼロである。

*SAP での照会.*　SAP S/4HANA Cloud Public Edition のドイツ向け Best Practices 2U8 では、Manage Cash Pools (Version 2)（F3266A）で header account、subaccount、振替方向、目標残高等を定める。会社が管理するプールの資金集中には Manage Cash Concentration（F3265）を使う。振替案の金額と銀行が実行した金額は別々の証憑から確かめる。本例の科目1160・2160は演習会社の勘定である。#link("https://help.sap.com/docs/s4hana-cloud-best-practices/intercompany-process-for-cash-concentration-2u8-de/manage-cash-pools-version2")[SAP Best Practices 2U8] ／ #link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/186460fdc35a4b64a713da9bb00deb1e/f7a76f4160db4fe6914262fdd8787e10.html")[SAP Help, Manage Cash Pools (Version 2)]
