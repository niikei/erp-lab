#import "terms.typ": term

= 支払翌日の復旧を受け入れる <case-payment-recovery>

2026-04-11、支払後に経理の帳簿が停止した。復元できたバックアップの最後の伝票は前日の支払提案 PLAN である。銀行からは RIM 宛ての118,200円を一度引き落としたとの通知が届いている。帳簿をこのまま担当者に戻してよいか。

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

*中断箇所を一つ変える.*　別名の演習用ディレクトリに同じバックアップを復元し、依頼の先頭 RUN 一件だけを記帳したとする。預金は181,800円になり、未払三明細の控えにも合う。ここで受入票のどの欄がまだ不合格か。2026-04-11の銀行明細を登録し、二つの支払との対応を記録した後ではどうか。受入票を閉じる根拠は引落額・相手・銀行参照番号と二つの決済伝票をつなぐ一組の記録である。

*時間の記録.*　#term("recovery-point-objective") は障害後に業務データをどの時点まで取り戻す必要があるかを定める。#term("recovery-time-objective") は業務を復旧するまでに許容する時間を定める。2026-04-10という転記日だけから、障害直前の何分間の処理が失われたかを求めることはできない。運用担当は停止時刻、復元点、再開時刻を時刻帯付きで引き渡す。経理は最後の受理番号と、復元点をまたぐ外部決済の証憑を引き渡す。

*SAP での分担.*　S/4HANA Cloud Public Edition のデータベースバックアップは SAP が管理する。復旧を依頼するときは、希望する時点、影響する処理、伝票での訂正が可能かをサポートに伝える。顧客側の FI 担当には、復旧点の前後に確定した取引を銀行・取引先の記録と照合する仕事がある。SAP HANA Platform で管理者が特定時点への復旧を実施する場合には、基になる data backup または snapshot と、その時点をカバーする log backup 等が取り上げられる。本演習の依頼列はアプリケーションレベルの記録である。#link("https://userapps.support.sap.com/sap/support/knowledge/en/3396152")[SAP KBA 3396152] ／ #link("https://help.sap.com/docs/SAP_HANA_PLATFORM/6b94445c94ae495c83a19646e7c3fd56/c4ac52fbbb5710148b85b71c4a8c1183.html")[SAP HANA Administration Guide · Point-in-Time Recovery] ／ #link("https://www.sqlite.org/backup.html")[SQLite Online Backup API]

#pagebreak()
== FI と BASIS が共同で作る受入票 <fi-basis>

基盤当番から「支払ジョブが終了した」と連絡が届いた。ここで三つの事実を分ける。ジョブの実行が終了したこと、支払伝票が確定したこと、銀行が指図を受け付けたことである。実行識別子を $j$、支払伝票を $p$、銀行参照を $b$ と書く。運用記録で確認するのは $j$ の状態と時刻であり、業務の受入に際しては $(j,p)$ と $(p,b)$ の対応を調べる。一つの銀行明細が複数の支払伝票をまとめるとき、$(p,b)$ は一対一とは限らない。

*設例.*　RIM-10 の銀行明細は一件、対応する支払伝票は二件である。担当者は支払案 PLAN、実行 RUN、二件の支払、2026-04-11の明細と照合伝票を順に示せるか。実行時刻を尋ねられたときは、元帳の転記日と、基盤がジョブを実行した時刻の区別も要る。本教材が保存する日付と伝票順から、現実の送金の秒単位の時刻を復元することはできない。

*同名ジョブの照合.*　ABAP の SM37 で FI_CLOSE を選ぶと、二回の実行が同じ名で並ぶことがある。ジョブ名 $n$ と実行番号 $k$ の組 $j=(n,k)$ で一回の実行を定める。教材の例では 22:10 の実行は Finished、23:07 の実行 00230701 は Canceled である。後者の job log には、ステップ 01 の更新確定に続いてステップ 02 の出力中断が記録されている。FI 担当は業務参照 DOC-75 から確定伝票を確かめる。更新済みであれば、再処理の候補は一覧の出力に限られる。#link("https://help.sap.com/docs/ABAP_PLATFORM_2020/b07e7195f03f438b8e7ed273099d74f3/4b2bbd0f4c594ba2e10000000a42189c.html")[SAP · Displaying a Job Log]

SM13 の成功行を読むには、そのシステムが処理済み更新要求を保持する設定かを確かめる。演習用 QAS は成功記録を保持する。実機で該当行が見つからないという観察だけから、更新の成否は決まらない。#link("https://help.sap.com/saphelp_snc700_ehp01/helpdata/en/3c/7ad8b964b74aac9e1d3e709b33e794/content.htm")[SAP · Update Statuses]

*Public Edition.*　SAP S/4HANA Cloud Public Edition 2608 の Application Jobs では、ジョブのテンプレートと実行詳細を確認できる。application log は業務ステップの結果を照会する手掛かりになる。SAP Cloud ALM の Job & Automation Monitoring を利用する場合は、接続先のシステムとジョブ監視データ収集の有効化を確認する。買掛担当へ引き渡すときは会社、対象日、支払実行の識別子、確定伝票、銀行参照の判明分を併記する。
#link("https://help.sap.com/doc/7c9e0bbbd1664c2581b2038a1c7ae4b3/2608.500/en-US/FSD_CE2608.pdf")[SAP · Feature Scope Description, Job Scheduling]　／　#link("https://support.sap.com/en/alm/sap-cloud-alm/operations/expert-portal/job-monitoring/job-automation-monitoring-details.html")[SAP · Job ＆ Automation Monitoring]

*製品版と担当範囲.*　Public Edition のソフトウェア更新は SAP が管理する。新リリースを受けたテストシステムで従来の業務ロール、照会範囲、支払・締めの処理を試す仕事が利用企業に残る。Private Edition とオンプレミスでは対象リリースを別に特定する。たとえば 2026 年10月版の Operations Guide の対象は SAP S/4HANA および SAP S/4HANA Cloud Private Edition 2025 FPS02 である。復元、更新、連絡を誰が行うかは、利用形態と運用契約に照らして定める。
#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD_PE/b89b8b9026e1456bb2a1df7c0d59c937/1485d139460246d2a4b936c0bb0ca272.html")[SAP · Offering Comparison]　／　#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/53e36b5493804bcdb3f6f14de8b487dd/465872ddedb84716bfd068f4c691a345.html")[SAP · テスト環境更新後の IAM]　／　#link("https://help.sap.com/doc/6c3b63ec437f421cbfd92d10131cd685/2025/en-US/OPS_OP2025.pdf")[SAP · Operations Guide]

*問.*　総額の一致後にも残る照会を、基盤当番から買掛担当への英文一文で書け。

*一例.*　“The payment job has finished. Which posted payments make up the ¥118,200 debit under bank reference RIM-10?”　「支払ジョブは終了しました。銀行参照 RIM-10 の引落 118,200 円は、どの支払伝票の合計ですか。」

#pagebreak(weak: true)
== 「工場の伝票は表示できるが親会社の伝票は開けない」 <case-company-auth-denied>

対象を SAP GUI の ABAP トランザクションとする。教材の QAS は品質保証用の架空システムである。利用者 MIKA が FB03 で工場の伝票を照会すると成功し、同じ操作で親会社の伝票を照会すると拒否された。伝票番号だけを控えても、この差を説明できない。利用者、システムとクライアント、操作時刻、取引コード、対象会社を一組として記録する。

*定義.*　#term("authorization-object") は検査対象の項目を定める。一件の権限は、それぞれの項目に許された値を与える。会計伝票の会社別検査なら、会社の集合を $C_i$、活動の集合を $A_i$ と書く。権限 $i$ が許す会社と活動の組は直積 $C_i times A_i$ である。利用者のもつ権限全体が許す範囲は
$ U = union.big_i (C_i times A_i) $
となる。したがって $(c,a) in U$ であるための必要十分条件は、$c in C_i$ かつ $a in A_i$ を満たす同一の $i$ が存在することである。

*反例.*　次の二件を MIKA の #term("user-authorization-buffer") から読んだとする。活動 02 は変更、03 は表示である。

#table(
  columns: (1.2fr, 1.2fr, 1fr, 1fr),
  table.header([*権限*], [*オブジェクト*], [*BUKRS*], [*ACTVT*]),
  [PLANT-DISPLAY], [F_BKPF_BUK], [L001（工場）], [03（表示）],
  [HQ-CHANGE], [F_BKPF_BUK], [H001（親会社）], [02（変更）],
)
H001 も 03 も表の中にある。しかし $("H001", "03")$ を含む行はない。項目ごとに値を集めてから直積を作ると、本来は許されない「親会社を表示する」という組が加わる。変更と表示を同時に付与するかはロールの設計で決まる。活動コードの大小から包含関係は導けない。

*照会の順序.*　取引の起動時には S_TCODE の TCD を調べる。起動後の業務チェックはプログラムと操作に依存する。SAP Learning の FB02 の例では F_BKPF_BUK に対して会社と変更活動 02 を要求する。教材では FB01・FB02・FB03 をそれぞれ作成・変更・表示の一回の業務チェックで表す。最初の検査が拒否なら、後続の会社別検査についてこの実行から得られる結果はない。

失敗直後に本人が SU53 を開き、対象となる失敗の検査値を控える。SU56 で同じ利用者のバッファを開き、実際に有効な権限と項目値を行ごとに照合する。教材の対象は QAS のクライアント 200 とする。画面には受付番号と UTC の時刻が残る。一つのタブの中で利用者ごとに直近の失敗一件を保持する。別の利用者の失敗も、本人の後続成功も、その一件を変更しない。実機の診断で必要なら、対象を限定した権限トレースで検査列を確かめる。引継票には必要な一組と業務目的を記し、職務分掌を踏まえて担当者が割当の要否を判断する。

#link(
  "https://learning.sap.com/courses/exploring-the-authorization-concept-for-sap-s-4hana-and-sap-business-suite/identifying-authorization-checks-in-the-sap-system",
)[SAP Learning・FB02 の二段階の検査]
#h(0.7em)
#link(
  "https://help.sap.com/docs/ABAP_PLATFORM_NEW/ad77b44570314f6d8c3a8a807273084c/526716b3439b11d1896f0000e8322d00.html",
)[SAP Help・SU53 と SU56]

== 誰が処理し、何が終わったか

*観測単位.*　一台の #term("application-server-instance") の中に複数の #term("work-process") がある。時刻 $t$ に観測した一行を $(s, n, t, p)$ と書く。$s$ はインスタンス、$n$ はその内部で付けた番号、$p$ は実行中のプログラムとする。異なる $s$ に対し同じ $n$ がありうる。番号を一つ控えただけでは実行場所を特定できない。

*例.*　工場の月末処理を探す。SM51 で二つの稼働インスタンスを確認し、SM66 で両方のバックグラウンド処理を調べる。08:40 UTC に二台目の No. 1 が月末プログラムを実行していた。二分後、SM50 の同じ行の状態は Waiting であった。この二時点の観測と両立する経過を二通り作れる。一つはプログラムが正常に終了して次の要求を待つ経過、もう一つは異常終了して次を待つ経過である。成否を判定するには、該当する一回の実行履歴を SM37 で開いて、状態とジョブログを読む。

*演習.*　#term("application-job") の教材画面 F1240 には、同じ名称の集計が四件ある。工場 L001 の基準日 2026-07-31 の帳票を引き渡したい。まず中断した回のログを読み、次に完了した回を会社と基準日で選べ。引継票に実行番号と帳票に記された預金残高を併記せよ。帳票を作らなかった実行と、帳票に零円を出力した実行とでは、経理に返せる答えが異なる。

#link(
  "https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/37e7a011a524405882af49cce79f0fb4.html",
)[SAP Help・Application Jobs]

#pagebreak(weak: true)
== 予約した時刻と帳票の時刻

*定義.*　#term("background-job") を順序のあるステップ列 $(s_1, dots, s_n)$ とする。各ステップに、プログラムとその入力を指定する。ABAP プログラムについて、会社や基準日などの選択値を名前で呼び戻すものを #term("selection-variant") という。教材の SM36 では工場の7月末の選択値を L001_20260731 として保持する。

*三つの日付.*　帳票の基準日を $d$、#term("job-start-condition") に指定した日時を $t_0$、処理が実際に開始した日時を $t$ とする。日時指定のジョブでは $t_0 <= t$ である。$d$ はデータをどこで区切るかを決める。たとえば7月末を基準日として、8月1日06:00に実行可能になった仕事が06:07に始まることがある。経理の問い「いつの残高ですか」と運用の問い「いつ走りましたか」は、それぞれ $d$ と $t$ を尋ねている。

*例.*　工場の預金は100,000円で、7月中に手数料600円を支払った。試算表を作成した後で、7月分の手数料300円を追加記帳する。7月末を指定して新たに集計すれば99,100円になる。元の #term("spool-request") に保存した額は99,400円である。同じ基準日でも、実行時に読み取れた仕訳の集合が異なる。引き渡した帳票の金額を確かめるには、その実行で出した帳票を開く。

*演習.*　SM36 で FI_MORNING を定義し、第一ステップで7月の締め伝票を調べ、第二ステップで試算表を作る。日時を指定してリリースし、SM37 で開始一分前と開始後の状態を比べよ。締め伝票がない場合、第一ステップで中断し、第二ステップの帳票は存在しない。経理が別途依頼した速報を同名の別ジョブで出力し、ジョブ名、実行番号、SP01 で引いたスプール依頼番号を引き継げ。

*実機との対応.*　ABAP Platform の SM36 には日時・即時のほか、ジョブ後やイベント後の開始条件もある。教材では定義済みの三つのプログラムに固定の選択値を渡す。教材時計を進めた時点で、開始条件を満たす予約を実行する。SM37 の Planned、Released、Finished、Canceled を観察できる。実機では実行待ちや実行中の状態も観測できる。スプール依頼は帳票データの保存先であり、プリンタなどへ送る出力依頼と区別する。F1240 では業務ジョブのテンプレート、開始条件、パラメータを指定し、実行後にログと結果を確認する。

#link("https://help.sap.com/docs/ABAP_PLATFORM_NEW/6b8fe8492ce14d24af5855c3d10701e3/4b2b2954365474fee10000000a421937.html")[SAP・SM36 のジョブ定義]　#link("https://help.sap.com/docs/ABAP_PLATFORM_NEW/b07e7195f03f438b8e7ed273099d74f3/4b2b2b4a365474fee10000000a421937.html")[開始条件]　#link("https://help.sap.com/saphelp_em700_ehp01/helpdata/en/64/c6c13b48c37855e10000000a114084/content.htm")[スプール依頼と出力依頼]

#pagebreak(weak: true)
== 移送の順序と受入 <case-transport-missing-field>

経理が、証憑番号を指定して仕訳の明細を引く帳票を依頼した。開発機 DEV には新しいデータ項目と、それを参照する帳票がある。検証機 QAS はまだそのどちらも持たない。DEV の変更を QAS に届ける単位を #term("transport-request") という。担当者は自分の #term("transport-task") に変更を記録する。すべての子タスクをリリースすると、親の依頼をリリースできる。このときエクスポートされた依頼が、対象システムの #term("import-queue") に載る。

*定義.*　項目定義を $d$、帳票を $p$ とする。$d prec p$ は「$p$ の有効化に $d$ を要する」を表す。検証機で有効なオブジェクトの集合を $S$ と書く。項目の取り込み後の状態は $S union \{d\}$ である。帳票の取り込みが $S union \{p\}$ を与える条件は $d in S$ である。この教材では条件を欠けば $S$ は変わらず、失敗した試行が履歴に一件加わる。

*例.*　項目と帳票を別の依頼で運ぶ。まだ両方とも存在しない検証機に、次の順で取り込んだとする。

#table(
  columns: (0.8fr, 1.6fr, 1fr, 0.9fr, 2.8fr),
  table.header(
    [*順序*], [*取り込むもの*], [*結果の $S$*], [*RC*], [*実行ログの要旨*]
  ),
  [1], [帳票 $p$（初回）], [$emptyset$], [0008], [参照先の項目 $d$ がない。],
  [2], [項目 $d$], [$\{d\}$], [0000], [項目を有効化した。],
  [3],
  [帳票 $p$（再実行）],
  [$\{d,p\}$],
  [0004],
  [帳票は有効。独語の見出しに警告がある。],
)
初回と再実行では帳票の依頼番号が等しく、実行回が異なる。初回の時点で帳票を照会できたかを問われたら、一行目の履歴を用いる。

*受入.*　一回の移送に対する #term("transport-return-code") は、各ステップのコード $r_i$ を使って $max_i r_i$ と表される。どのオブジェクトが何を報告したかは個々のログに戻って調べる。さらに帳票で、出資伝票 CAPITAL の二明細を照会せよ。工場では預金が $+100000$ 円、資本金が $-100000$ 円であり、合計は零である。親会社では二行の絶対額が各 $30000$ 円となる。合計だけを調べる検査では、会社の取り違えを発見できない。

*実機との対応.*　ABAP Platform では SE09 と SE10 から Transport Organizer を開ける。STMS のインポート履歴で対象システム、依頼番号、各ステップの結果を照合する。実機では一部のオブジェクトだけが失敗する場合もある。本演習では一つの開発機、一つの検証機、二つの Workbench オブジェクトを扱う。

#link("https://help.sap.com/docs/ABAP_PLATFORM_NEW/4a368c163b08418890a406d413933ba7/5738e1754eb711d182bf0000e829fbfe.html")[SAP・Transport Organizer]　#link("https://help.sap.com/docs/ABAP_PLATFORM_NEW/4a368c163b08418890a406d413933ba7/85b8e942db8911d2b449006094b9ea64.html")[インポート履歴]　#link("https://help.sap.com/docs/SAP_NETWEAVER_AS_ABAP_FOR_SOH_740/4a368c163b08418890a406d413933ba7/5738e26c4eb711d182bf0000e829fbfe.html")[リターンコード]

#pagebreak(weak: true)
== 帳票はあるが、倉庫に紙が届いていない <case-complete-but-paper-missing>

*設例.*　経理は朝の試算表を倉庫に二部、経理室に一部届けるよう依頼した。倉庫から「一部しか受け取っていない」と電話が来た。試算表を作ったジョブの状態は Finished である。次に何を調べればよいか。

*定義.*　#term("spool-request") は、印刷用に作成した帳票データを保持する記録である。そのデータを装置に送る一回の指示を #term("output-request") という。一つの帳票 $s$ に出力依頼の集合 $O(s)$ を対応させる。各 $o in O(s)$ は送出先 $d(o)$ と依頼部数 $c(o)$ を持つ。帳票を保存した時点で $O(s)$ は空でもよい。

*観測.*　倉庫の装置 WH01 では #term("host-spooler") が受け付けた時点で状態が Complete になる。経理の装置 FI01 では、ホストへの引渡しから装置の完了応答までの状態が Printing である。同じ Complete でも、最後に応答を返した場所はこの二台で異なる。受領票は現場で人が何部受け取ったかを示す別の証拠である。

#table(
  columns: (0.9fr, 1.1fr, 0.7fr, 1.8fr, 1.2fr),
  table.header([*出力依頼*], [*宛先*], [*部数*], [*最後の応答*], [*受領票*]),
  [SHIP01], [WH01・倉庫], [2], [ホストが受付], [WH-17・1 部],
  [FILE01], [FI01・経理], [1], [装置が完了を報告], [未着],
)

*命題.*　ホスト受付までの履歴から、実際に印刷された部数は一意に定まらない。

*証明.*　ホストが二部の指示を受け付けた後に、装置が一部出して紙詰まりを起こす場合と、二部とも出す場合を取る。装置からの応答が戻らなければ、どちらの履歴もホストの受付で終わる。さらに、どちらの場合も担当者が最初の一部だけを受け取って受領票を返しうる。したがって表の観測値からこの二通りを識別できない。$square$

*引継ぎ.*　依頼部数の総和は $2 + 1 = 3$ 部、受領票で確認した総数は一部である。差の二部は受領票で確認できていない部数を表す。追加印刷に先立ち、担当者に装置と排紙トレイの確認を求める。SP01 で元のスプール依頼を開けば、試算表の預金は初回の集計時に記録した 99,400 円のままである。

*実機との対応.*　ABAP Platform の SP01 ではスプール依頼と出力依頼の状態を照会できる。ホスト側から状態を取得できない接続では、ホストへの引渡しで Complete になる場合がある。教材では装置の応答をボタンで進め、電話等で受け取った受領票を別に記録する。
#link(
  "https://help.sap.com/docs/ABAP_PLATFORM_NEW/290ce8983cbc4848a9d7b6f5e77491b9/4ea6e7fe507e25cfe10000000a421937.html",
)[SAP Printing Guide・出力依頼の状態]
