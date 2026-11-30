#import "terms.typ": term

= 支払翌日の復旧を受け入れる <case-payment-recovery>

四月十一日、支払後に経理の帳簿が停止した。復元できたバックアップの最後の伝票は前日の支払提案 PLAN である。銀行からは RIM 宛ての118,200円を一度引き落としたとの通知が届いている。帳簿をこのまま担当者に戻してよいか。

== 残った資料

資金担当が保管していた銀行通知には、参照番号 RIM-10 と、A-DUE への30,000円、B-EARLY への88,200円が載っている。買掛担当の控えでは、第三の請求 E-ZERO は全額貸方票で相殺された。E-ZERO に対応する振込は零件である。開始時の銀行勘定は300,000円。復旧後には RIM の二請求50,000円と12,000円、PINE の一請求4,000円が未払いとして残る。

演習の入力は四つある。バックアップ `backup.db`、帳簿に対する三件の依頼の控え `requests.erp`、銀行の通知 `bank-advice.json`、買掛担当の明細控え `ap-control.json` である。すべて架空の資料で、外部の銀行への送信経路はない。次の二行を実行し、三行目の照会で復元直後の預金を読め。復元先には空いている名前を使う。

```sh
python3 exam/recovery.py prepare .lab/restore
python3 exam/recovery.py restore .lab/restore
mise run erp report .lab/restore/ledger.db 2026-04-11 balance
```

復元直後、預金には300,000円がある。帳簿は開き、貸借も一致する。一方、銀行が示す残高は $300000 - 118200 = 181800$ 円である。銀行が受けた送金をもう一度依頼すれば、現実に二回目の支払が起こり得る。ここで再実行する対象は、帳簿への依頼三件である。

== 再処理の固定点

依頼列 $w$ を順に適用する操作を $T_w$、復元直後の状態を $s$ とする。同じ識別子と同じ内容の組を記録済みとして扱い、各依頼が一つの transaction で確定すれば、最初の適用が成功した状態について
$ T_w (T_w (s)) = T_w (s) $
となる。二度目には先頭から順に各依頼が記録済みであり、一つも状態を変えないからである。最初の処理が途中で止まった場合にも、再実行は確定済みの先頭部分を読み飛ばす。本例では一件目の RUN が三つの決済伝票を生成する。この三伝票と RUN 自身は一緒に確定する。

#pagebreak()
== 業務再開の受入票

```sh
mise run erp run .lab/restore/ledger.db .lab/restore/requests.erp
mise run erp run .lab/restore/ledger.db .lab/restore/requests.erp
python3 exam/recovery.py accept .lab/restore
```

一度目は三件を記録し、二度目は同じ三件を記録済みと返す。受入票には物理的整合、最後の伝票、預金額、支払の内訳、銀行との対応、未払三明細が別々に載る。各欄について、その一致を確かめる資料を一つ挙げよ。銀行の引落総額だけから E-ZERO の相殺を導くことはできるか。

*中断箇所を一つ変える.*　別名の演習用ディレクトリに同じバックアップを復元し、依頼の先頭 RUN 一件だけを記帳したとする。預金は181,800円になり、未払三明細の控えにも合う。ここで受入票のどの欄がまだ不合格か。四月十一日の銀行明細を登録し、二つの支払との対応を記録した後ではどうか。受入票を閉じる根拠は引落額・相手・銀行参照番号と二つの決済伝票をつなぐ一組の記録である。

*時間の記録.*　#term("recovery-point-objective") は障害後に業務データをどの時点まで取り戻す必要があるかを定める。#term("recovery-time-objective") は業務を復旧するまでに許容する時間を定める。四月十日という転記日だけから、障害直前の何分間の処理が失われたかを求めることはできない。運用担当は停止時刻、復元点、再開時刻を時刻帯付きで引き渡す。経理は最後の受理番号と、復元点をまたぐ外部決済の証憑を引き渡す。

*SAP での分担.*　S/4HANA Cloud Public Edition のデータベースバックアップは SAP が管理する。復旧を依頼するときは、希望する時点、影響する処理、伝票での訂正が可能かをサポートに伝える。顧客側の FI 担当には、復旧点の前後に確定した取引を銀行・取引先の記録と照合する仕事がある。SAP HANA Platform で管理者が特定時点への復旧を実施する場合には、基になる data backup または snapshot と、その時点をカバーする log backup 等が取り上げられる。本演習の依頼列はアプリケーションレベルの記録である。#link("https://userapps.support.sap.com/sap/support/knowledge/en/3396152")[SAP KBA 3396152] ／ #link("https://help.sap.com/docs/SAP_HANA_PLATFORM/6b94445c94ae495c83a19646e7c3fd56/c4ac52fbbb5710148b85b71c4a8c1183.html")[SAP HANA Administration Guide · Point-in-Time Recovery] ／ #link("https://www.sqlite.org/backup.html")[SQLite Online Backup API]
