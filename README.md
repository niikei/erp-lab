# ERP Lab · 取引をたどる ERP

自転車を十台組み立て始め、八台が完成し、五台を引き渡した。月末に残る二台と三台は、決算書のどこに現れるか。Rust と SQLite の帳簿で一社の取引を記録し、数量・金額・元伝票を突き合わせる。

**[教材ホーム](https://niikei.github.io/erp-lab/)** · **[ブラウザで帳簿を開く](https://niikei.github.io/erp-lab/lab/)** · **[教科書をブラウザで読む](https://niikei.github.io/erp-lab/book/)** · **[ERP 辞典で引く](https://niikei.github.io/erp-lab/reference.html)** · [オフライン版](output/reference.html) · [Typst 原稿](book/main.typ) · [英和辞典の DuckDB](book/dictionary.duckdb) · [Lean の証明](proof/Journal.lean)

伝票・帳票・教材の日付は `YYYY-MM-DD` で表す。たとえば FB01 の転記日には `2026-07-31` と入力する。SAP S/4HANA Cloud の業務ユーザー設定では、この表示は日付書式コード `6` に当たる。[SAP Help · DateFormatCode](https://help.sap.com/docs/SAP_S4HANA_CLOUD/f1531d40f450474dbf95f0404cb62007/640fb5fa26664a7486de073b1882405c.html)

本社の SAP GUI と組立工場のブラウザから同じ伝票を開くと、どのサーバーを通るか。[青葉自転車工業の構成図と障害票](https://niikei.github.io/erp-lab/book/#aoba-network)で、ASCS、PAS、AAS、Web Dispatcher、HANA までの接続を追える。[draw.io 原図](book/figures/aoba-landscape.drawio)の第2シートは同社の BTP と認証基盤を扱う。

ERP 辞典は全分野を横断する。[SE16H](https://niikei.github.io/erp-lab/reference.html?q=se16h)、ユーザー管理の SU01、プロファイルパラメータの RZ11、列名 BKPF-BUDAT などをそのまま検索できる。タグで対象を絞ることもできる。

[英日からドイツ語・コードを答える](https://niikei.github.io/erp-lab/code-desk/?practice=meaning)。語源辞典の48項目について、同じ英語名・日本語訳からドイツ語名とコードを順に答える。各段階の正答率を別々に記録する。[英日 → ドイツ語](https://niikei.github.io/erp-lab/code-desk/?practice=meaning-de)と[英日 → コード](https://niikei.github.io/erp-lab/code-desk/?practice=meaning-code)も個別に練習できる。

[ACDOCA の列を練習する](https://niikei.github.io/erp-lab/code-desk/?practice=acdoca)。[教科書の配賦例](https://niikei.github.io/erp-lab/book/#ledger-fields)では、工場共通（UTIL）から組立（ASSY）に配った電力費を調べる。勘定を示す RACCT と、配賦先・配賦元を読み取る RCNTR・SCNTR を同じ行で見比べる。

[ドイツ語の単語で遊ぶ](https://niikei.github.io/erp-lab/code-desk/?practice=words)。16語を使った48問。ドイツ語の意味を英語または日本語で答える、英日対訳を見てドイツ語を思い出す、SAP の用語の空欄に一語を補う、という三種類の問題を解く。解答解説では同じ単語が別のテーブル・列・操作名のどこに現れるかを発音付きで確認できる。

[SAP 語源辞典を引く](https://niikei.github.io/erp-lab/code-desk/?lexicon=)。48項目をコード・ドイツ語・英語名・日本語で検索できる。例えば `Kopf` と引くと会計伝票と購買伝票のヘッダが並ぶ。ドイツ語の発音、綴りの手掛かり、英日対訳の用例、出典を各項目に収録した。辞典の見出し語には双方向の練習問題があり、通常のコード問題でも収録語は「ドイツ語ヒント」と解答解説で参照できる。

[コード当番を遊ぶ](https://niikei.github.io/erp-lab/code-desk/)。経理・購買・製造・BASIS・クラウド運用の658問から、最大8問ずつ出題する。英語名、取引コード、列名、現場での判断をタイピングでも四択でも答えられる。[テーブルと列の練習](https://niikei.github.io/erp-lab/code-desk/?practice=table-field)ではテーブル名を単独で問い、列の問題では解答後に所属テーブルの用途、英日名、ドイツ語名の読み方と発音を確認できる。候補は標準で問題文が出そろって2秒後に現れる。F2 または画面上で「すぐ」「2秒後」「表示しない」「ボタンで表示」を切り替えられる。標準では回答後に正解と解説がポップアップで開く。解説をスクロールしても下端の「次の問題へ」は同じ位置にあり、タップまたは Enter で進める。スマホでは解説本文を左へスワイプしても進める。左に引くと右端に次の問題番号が現れる。上端は左右どこからでも下に引ける。本文も先頭から下に引くと問題に戻り、途中ではそのままスクロールできる。関連する問題には覚え方と、出典のある略称やドイツ語の項目名を添えた。解説と当番記録では、♪ の付いたドイツ語をタップするとその発音を聞ける。音声は [Piper の Thorsten 音声モデル](https://huggingface.co/rhasspy/piper-voices/blob/main/de/de_DE/thorsten/medium/MODEL_CARD) で合成し、公開 HTML に同梱している。タグと難易度（★〜★★★）で範囲を選べる。各問の挑戦数・正解数はブラウザに保存する。「苦手な問題だけ解く」は直近が不正解、または通算正答率が75%未満の既出問題を選ぶ。

[教科書実習「一枚の伝票から読む SAP の構造」](https://niikei.github.io/erp-lab/play/academy.html?station=study-architecture)では、GUI と Fiori で同じ伝票を開き、要求の経路を比較する。[GUI・Fiori 構成図](https://niikei.github.io/erp-lab/figures/sap-architecture.svg)と[クラウド・社内システム配置図](https://niikei.github.io/erp-lab/figures/sap-hybrid-landscape.svg)を収録した。後者は経理担当の照会と運用担当のサポートケースを起点に、SAP BTP、Cloud Connector、Web Dispatcher、企業認証、SAP for Me、Joule の役割を示す。

## 工場経理システムを開く

**[工場 L001 の業務端末](https://niikei.github.io/erp-lab/play/academy.html)** · [親会社 H001](https://niikei.github.io/erp-lab/play/academy.html?company=H001) · [オフライン版](https://github.com/niikei/erp-lab/releases/latest/download/academy.html)

初めてなら「この工場で何をするの？」から、注文した車輪が倉庫に届くまでを見学できる。「SM37 って何？」では、倉庫からの問い合わせメモを読み、実行一覧を開き、ログに残った出力時刻と参照番号で返事をする。同じ実行を通常業務の別タブでも照会できる。[SM37 を開く](https://niikei.github.io/erp-lab/play/academy.html?tcode=SM37) · [初めての方へ](https://niikei.github.io/erp-lab/play/academy.html?mode=guide)

練習には架空の伝票と銀行明細を使う。公開版の業務端末は、転記と照会を利用者のブラウザ内で処理する。同じブラウザープロファイルを共用すると、次に使う人もその帳簿を開ける。保存領域は `niikei.github.io` 単位で共有される。書き出した SQLite 帳簿や手帳を渡すと、受け取った人もその中身を読める。

銀行振替は `F0691` で支払依頼を登録し、支払会社で「支払依頼をリリース」を選ぶ。受取会社でも同じ依頼番号で処理履歴を読める。Released は支払に回せる状態を表す。着金額は受取口座の銀行明細で指図参照と突き合わせる。[親会社の業務端末](https://niikei.github.io/erp-lab/play/academy.html?company=H001)

銀行明細の日末監視は `F6388 照会基準日 [明細表の期末日]` で開ける。例として `F6388 2026-11-01 2026-10-31` は11月1日までに受領した10月31日の明細を使う。同日残高、未照合件数、期末後の預金仕訳を順に調べられる。教材の6月の明細二通で試すには[銀行明細の取込演習](https://niikei.github.io/erp-lab/play/academy.html?station=bank)を開く。

取引コードを打ち、Enter で業務を開く。「銀行照合」や英語の `cash pooling` でも候補を絞れる。↓・↑ で選び Enter で開く。空欄で ▾ または F4 を押すと、このタブで最近開いた機能が先に並ぶ。`FB01` で一般仕訳を転記し、`FB03` で伝票番号を選ぶ。`SE16H ACDOCA RACCT=5100` では同じ会社の費用勘定を調べられる。`FBL3N 1000` は業務日までの預金明細を表示する。 `F2217 2100 OPEN 2026-07-31 0L PO-A` では勘定 2100 の未消込行を選ぶ。[元帳消込の実習](https://niikei.github.io/erp-lab/play/academy.html?station=gl-items-desk)で、残高零の五行を F.13 で消し込み、FBRA で消込だけを取り消せる。`Ctrl+K`（Mac は ⌘K）で取引コード欄に戻る。会社帳簿はブラウザの IndexedDB に保存され、同じオリジンの別タブでも使える。二つのタブで同時に転記した場合も、各伝票を一つのデータベーストランザクションで記録する。SQLite の書き出しにも対応する。旧版の帳簿も読み込める。同じ伝票IDに異なる入力が残っていた場合は、会社コードの下に表示される「旧版の記録を保存」から旧版の内容を書き出し、現在の帳簿と照合する。

仕訳の入力中に項目名を選ぶか F1 を押すと、英和辞典が開く。取引コード欄に `MR11SHOW` や `F3266A` を入力して F1 を押すと、該当アプリの説明を引ける。辞典の中で用語・症状・会話をたどり、「教科書 … 頁を読む」で同梱の本文を参照する。「この項目を演習する」で関連する当番を別タブに開ける。Esc で元の入力欄に戻る。辞典だけを開いたときは検索欄で ↓ を押すと候補へ、Enter で本文へ移る。検索語・対象区分は関連項目からブラウザーの「戻る」で復元される。

[BASIS の権限診断を始める](https://niikei.github.io/erp-lab/play/academy.html?station=authorization-desk)。`SU53 MIKA` で直近に拒否された項目値、`SU56 MIKA` で利用者のバッファを確認する。`ZFI_AUTH MIKA FB03 H001` は教材の QAS で親会社の伝票照会を検査する。Rust 版では `mise run erp qas-check MIKA FB03 H001` で同じ検査列を読める。

[同額の発注二件を GR/IR で照合する](https://niikei.github.io/erp-lab/play/academy.html?station=grir-desk)。`MR11` で追加請求のない発注だけを整備し、翌月に請求が届いたら `MR11SHOW` で元の整備伝票を取り消す。[月末の仕訳と発注明細](https://niikei.github.io/erp-lab/lab/?case=grir-maintenance&report=grir-position&day=2026-08-31) には同じ伝票が入っている。

[月末の会社間利息を照合する](https://niikei.github.io/erp-lab/play/academy.html?station=pool-interest-desk)。通常業務では `ZPOOL_INT` で利率の登録、試算、計上、利息の決済ができる。`POOL` に戻ると、親子の元本と未決済利息を同じ基準日で照合できる。

通常業務で `F2293 転記日 基準日` を入力すると、その会社で対象日を締めた月末伝票を調べられる。例は `F2293 2026-07-31 2026-08-01`。仕訳審査で PERIOD-CLOSED が出た場合は、F2729 の判定履歴から、失敗時の二つの日付を引き継いで照会できる。

実在の顧客情報・口座情報・本番の証憑は入力しないこと。保存はこのプロジェクトの GitHub Pages、ローカルホスト、ダウンロードして開く HTML で利用できる。他の配信元では会社帳簿と進捗をメモリ上に置く。

[仕訳の申請と審査](https://niikei.github.io/erp-lab/play/academy.html?station=journal-review)では、工場の組立部門にかかった手数料の通知と、提出された仕訳を照合する。通常画面では `F2547A` で申請し、`F2728` の受信箱と `F2729` の送信箱で判定をたどる。承認後に転記できた版には、元帳の伝票番号が付く。[8月1日の申請履歴](https://niikei.github.io/erp-lab/lab/?case=journal-review&report=journal-verification&day=2026-08-01)

たとえば `POST 2026-07-31 PO7 ME21N RIM WHEEL 4`、`POST 2026-07-31 GR7 MIGO PO7 4`、`POST 2026-07-31 INV7 MIRO GR7 12000` で発注、入庫、仕入請求を登録する。`FBL1N RIM` で残った仕入債務を照合できる。得意先の請求を過去の基準日で調べるときは `FBL5N AO CLEARED 2026-08-01` と入力し、消込伝票を開く。通常明細の状態は OPEN・CLEARED・ALL から選べる。取引先をすべて表示する場合は `*` を使う。[月末の帳簿](https://niikei.github.io/erp-lab/lab/?case=partner-history&report=partner-items&day=2026-08-01)・[月末の顧客照会を練習する](https://niikei.github.io/erp-lab/play/academy.html?station=partner-items)。「機能一覧・入力例」に取引コードと業務操作を収めた。BASIS の障害調査には QAS の訓練ログを用いる。取引コード欄に `SM37 FI_CLOSE` と入力すると、同名ジョブを実行番号で選び、ステップとメッセージを照合できる。[障害切り分け当番](https://niikei.github.io/erp-lab/play/academy.html?station=triage)では、中断したプログラムと業務参照を引き継ぐ。

[初心者ガイド](https://niikei.github.io/erp-lab/play/academy.html?mode=guide)は600円の銀行通知を使い、[当直演習](https://niikei.github.io/erp-lab/play/academy.html?mode=course)は配属された課題に取り組む。どちらも通常業務から独立した帳簿を使う。

初めての方は業務端末の「この工場で何をするの？」から担当を選べる。経理の席では「銀行が600円引き落としたら、工場の預金はどうなるか」を考える。運用の席では、朝の帳票が見当たらないという電話に応じる。ERP・FI・BASIS の説明はその場で開ける。「分野」で全業務を選ぶと、[工場の製造と購買](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=month-one)、[BASIS の稼働監視](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=process-monitor)、[F1240 のジョブ照会](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=application-jobs)などを選べる。証憑がある手順では値を一欄ずつ入力し、仕訳・入出庫を試算してから実行する。検索結果の「資料」は英日辞典の対応記事を開く。

[開発から届いた帳票](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=transport-organizer)では、二人分の変更を一つの移送依頼にまとめる。[通常業務の SE09](https://niikei.github.io/erp-lab/play/academy.html?tcode=SE09)では自分で依頼を作れる。SE10 で担当者のタスクを調べ、STMS で検証機に取り込み、依存する項目が欠けていた場合は初回のログから復旧する。届いた帳票で、工場と親会社の出資伝票をそれぞれ照合できる。

倉庫から「印刷をお願いしたのに紙が一部しかない」と連絡が来たら、出力依頼の宛先・依頼部数・ホストや装置からの応答を順に読む。現場から届いた受領票を記録し、同じ試算表の数字と届け先ごとの部数を引き継ぐ。[SP01 の初心者実習](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=spool-delivery) · [通常業務の SP01](https://niikei.github.io/erp-lab/play/academy.html?tcode=SP01)

[BASIS の夜間当番](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=job-scheduling)では、SM36 で工場の試算表を予約し、SM37 のログと SP01 の保存帳票を引き継ぐ。通常業務では自分の帳簿を使ってジョブを登録できる。日時指定は日本標準時の教材時計を進めて実行する。F1240 では業務ジョブのテンプレートを選び、開始日時と帳票の基準日を指定する。

[支払依頼から銀行引落への実習](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=treasury-payment)では、親会社から工場への35,000円を追う。通常業務でも F0691 で依頼を登録・リリースし、F111 で新規貸付または元本返済を選んで支払う。銀行明細を取り込んだ後、指図参照の合う引落を預金に記帳し、F1520 で照合できる。受取会社では自社の口座明細から着金を確認する。

会社コード欄または `COMPANY H001` で親会社、`COMPANY L001` で工場の帳簿を開く。工場で `POST 2026-10-31 S pool-lend H001 SW-31 80000`、親会社で `POST 2026-10-31 H pool-borrow L001 SW-31 80000` と記帳する。`POOL 2026-10-31` では、各社の貸借伝票と残元本を原振替参照ごとに突き合わせ、元伝票や会社別の銀行照合表を開ける。照会先で「会社間照合に戻る」を選ぶと、同じ基準日の同じ参照に戻る。`BANK 2026-10-31` は選択中の会社の銀行照合表を開く。これらは教材のコマンドである。

`F3265 2026-10-31` で親子の帳簿から資金集中の振替案を作る。子口座の目標残高、振替方向、一回の下限・上限を指定し、振替後の予測残高と不足額を確認する。試算を繰り返しても伝票は増えない。

`F3266A 2026-10-31` は資金プール契約台帳を開く。契約参照、有効期間、方向、目標と上下限を登録し、変更履歴で改定前後の値を読む。F3265 は基準日に有効な登録を読み込む。そこで条件を書き換えた結果には「仮条件による試算」と表示される。

`F0691` は銀行振替の支払依頼を登録する。F3265 の振替案から予定日・会社・円額を引き継ぐか、直接入力する。同じ指図参照を再送すると、内容の一致を確かめて元の依頼番号を返す。`F0691 PR-000001` のように番号で照会し、支払側と受取側の銀行明細へ移動できる。依頼登録の時点では両社の預金は動かない。 明細の取込基準日を変えると、指図参照と同じ EndToEndId が報告された行を両口座別に照会できる。[同額二件の着金照会](https://niikei.github.io/erp-lab/play/academy.html?station=transfer-evidence)では、別々の日に届く二社の銀行参照を突き合わせる。

`FF_5` または `F1680` で銀行明細の XML を検査・登録する。10月31日の教材例は自社の円口座を表示する。`F1564 2026-11-01` で11月1日までに受領した明細表を開ける。`BANK 2026-11-01` は直近の明細表の期末残高を、同じ期末日の帳簿残高と比較する。明細表の取込と貸借の記帳、銀行照合はそれぞれ独立した操作である。

`F1520 2026-11-01` を開くと、受領済みの銀行明細一行と一件以上の預金仕訳を照合できる。複数選択では入金を正、出金を負として差額を計算する。「元伝票を照会」で会社・年度・伝票番号と各行の借方・貸方を確かめられる。照合待ちの候補でも、すでに照合した仕訳でも開ける。[銀行照合の訂正](https://niikei.github.io/erp-lab/play/academy.html?station=bank-items)では、同額の貸付二件から取引通知が指定する伝票を特定し、誤照合の取消と再照合を同じ画面で練習する。

下線のある用語を選ぶと、その場で英日辞典を引ける。「伝票タイプ」には英語の見出し、別名 Document Type、定義、仕訳例が載る。Esc で元の入力欄に戻る。右上の「用語辞典」は読み、略語、SAP のメッセージ番号（例 `F5 117`）で検索できる。用語に結び付いた担当者同士の英日会話を入力中の画面で開ける。初心者ガイドの最後は基準日を変えて預金と費用の残高を照合する。

当直コースでは Enter で最初の当直に入る。銀行から届いた手数料通知を読み、`FB01` で転記キー・勘定・金額を入力する。入力途中の行は `DRAFT` で一覧に戻り、`EDIT 行番号 転記キー 勘定 円額` で訂正できる。借方・貸方の合計と、証憑が裏付ける勘定別の取引高を順に照合する。転記した伝票は `FB03` で開き、`SE16H` と自分の SQL で元帳明細まで照合できる。証憑の読み方や操作に迷ったら `?` で手帳を開く。Esc で配属先に戻れる。進捗と入力途中の仕訳は同じブラウザに保存される。別のタブで同じ仕訳を更新すると、次の入力時に先に保存された明細が表示される。旧版の手帳は初回起動時に引き継ぐ。その後、旧版で進めた分は手帳ファイルで持ち込める。打鍵、Enter、転記、銀行照合で異なる音が鳴る。「操作音」と音量はキーボードでも調整できる。同じ配信元を開いている工場・親会社のタブに設定が反映され、次回にも引き継がれる。日本語の変換を確定した後、もう一度 Enter を押すと業務を実行する。業務端末では新規の転記・照合・取消に受付印が付き、同じ受付IDを再送すると「登録済み」と表示する。「別の端末に手帳を持ち出す」から進捗と仕掛中の帳簿を一ファイルに保存し、別のブラウザで再開できる。

製造業の29帳簿、各節の判断・計算、英和辞典、月次と年度の実技試験まで、教科書を開かずに進める。BASIS 当番では支払ジョブの失敗を追い、銀行への二重送信を防ぐ。復旧当番では SQLite のバックアップを実際に戻し、復元点で欠けた仕訳を回復する。SAP の画面・ログと移送は簡略化した演習で、対応する版や出典をゲーム内で引ける。

[今日いくら送れるかを調べる](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=cash-forecast)。工場の預金から銀行引落待ちの振込と来月の仕入代金を差し引き、留保額を守って親会社へ送れる額を答える。[通常業務の F2332](https://niikei.github.io/erp-lab/play/academy.html?tcode=F2332)では自分の帳簿で基準日と予測末日を指定できる。F0735 で元の請求書・入金・支払依頼まで戻れる。Rust の同じ計算は `mise run erp cash-forecast DB 2026-07-31 2026-08-31 20000` で読める。ブラウザの支払依頼台帳は SQLite の外にあるため、CLI では任意の第5引数に依頼の JSON 配列（id、reference、due、released、payer、receiver、文字列の amount）を指定する。

[資金集中の当番を開く](https://niikei.github.io/erp-lab/play/academy.html?station=pool)。工場が目標残高だけを残して親会社に余資を貸す。各社の銀行明細を照合し、連結担当に預金総額と会社間貸借を引き継ぐ。[翌日の返済当番](https://niikei.github.io/erp-lab/play/academy.html?station=pool-return)では、同額の借入二件から返済通知が指定する一件を探す。親会社と工場で伝票番号は異なる。`BANK HQ 2026-11-01` で親会社の銀行照合表を開く。差額がゼロになった後も、入出金の各行で照合伝票番号を確かめる。

ダウンロードした `academy.html` は一ファイルで動く。手元のソースから再作成するには Poppler（`pdftotext`）を入れて `mise run academy` を実行する。

### 四件で遊ぶ短編

[月末夜勤局を開く](https://niikei.github.io/erp-lab/night-desk/)。

月末夜勤局は、一晩に届く四件の照会を解く FI のゲーム。Enter で出勤し、T-code と番号を入力して証憑を読む。返答は ↑ ↓ と Enter で選び、伝票番号や金額を添えて引き継ぐ。手帳は `?`、端末へ戻るには Esc。時間制限はない。再挑戦すると証憑が変わる。`?shift=42` のように当直番号を指定すれば同じ問題を再現できる。ローカルでは [ゲームの入口](browser/night-desk/index.html) をブラウザで開く。

案件中に F1 を押すか、依頼文の下の英語の用語を選ぶと、辞典の定義と英日用例が別タブで開く。たとえば工場経理の当番では [GR/IR clearing account（入庫・請求仮勘定）](https://niikei.github.io/erp-lab/#glossary-gr-ir-clearing-account) を引ける。元のタブには入力途中のコードと照会済みの証憑が残る。公開版の当直は最初の画面に四件分の資料を収めており、回線を切っても引継ぎまで進められる。 根拠となる伝票番号や金額を確定すると、「引継済」の印に獲得点が付く。画面上部の「操作音」で消音でき、音量と消音の設定は工場経理システムとも共有される。

## 最初に試す

公開演習はインストール不要で、Rust と SQLite がブラウザ内で動く。4月末の仕掛品から伝票をたどることも、自分で転記することもできる。記録はブラウザの演習帳簿ごとに残る。「SQLite 帳簿を保存」で手元に取り出せる。「SQLite 帳簿を開く」で端末の ERP Lab 帳簿を選ぶと、ブラウザに演習用の写しを作る。同一ファイルを開き直せば、加筆した写しから再開できる。[工場の配賦図](https://niikei.github.io/erp-lab/lab/?case=plant-services&report=distribution) · [月次試験の引継帳簿](https://niikei.github.io/erp-lab/lab/?case=monthly-exam) · [年度決算の初見試験](https://niikei.github.io/erp-lab/lab/?case=year-end-17821)

手元の端末では、mise と rustup があれば次の一回で二か月分のローカル帳簿が開く。二回目は記録済みの伝票を識別し、同じ帳簿のまま再開できる。

```sh
mise trust
mise install
mise run workbench
```

端末に表示される [演習画面](http://127.0.0.1:8765/) を開く。最初の基準日は2026-04-30である。**仕掛品 ¥40,000** を選ぶと、材料の払出、賃金、完成振替の三件に分かれる。それぞれの伝票から元の製造指図へ進める。基準日を2026-05-31に変え、伝票検索で `PAY-K` を開くと、購買から支払までをたどれる。転記画面で証憑を入力し、「転記をシミュレート」で予定仕訳・消込対象・在庫増減を確認できる。「帳簿に転記」で同じ SQLite DB に記帳する。サーバーの停止は Ctrl+C。

特定の課題から始めるには `mise run case` で一覧を開く。たとえば `mise run case plant-services` は工場の電力費を配賦した帳簿を起動する。「製造・在庫」→「配賦の根拠」で、組立・仕上・梱包への配賦図を開ける。課題ごとに `.lab/cases/` の独立した DB を使う。再度起動すれば、自分で追加した伝票も残る。

端末だけで演習するには `mise run workshop`、続いて `mise run erp trace .lab/cycle.db PAY-K` を実行する。`PAY-K` は5月の支払である。照会の元伝票をたどると4月の発注 PK と入荷 GRK に至る。以下は自分で空の帳簿から始める場合の手順である。

同額の二つの入金を扱うには、[2026-08-03の消込候補](https://niikei.github.io/erp-lab/lab/?case=cash-matching&report=cash-matches&day=2026-08-03)を開く。得意先 AO の六万四千円には候補が四本ある。請求や入金を選ぶと実際の伝票に戻れる。基準日を5日に変え、送金通知が届いた後の違いを確かめられる。

## 学習の道筋

| 到達点 | 課題 | 自分で説明できること |
| --- | --- | --- |
| 貸借と残高 | [最初の二伝票](lessons/first-journal.md)を手で記帳し、実行結果と照合する | 借貸が一致していても勘定や相手先を取り違えうる理由 |
| 製造業の月次 | 4月の十台のうち、未完成・在庫・引渡済みの各数量から WIP・製品・売上原価を算出する | 一台分の材料と賃金がどの伝票で次の勘定へ移るか |
| 原価センタの配賦 | [工場の共通費](book/cost-centers.typ)を検針値で配り、演習画面で送り手から受け手へたどる | 元の費用、部門の負担、製造指図に集まる原価の違い |
| 担当者の照会 | [症例辞典](https://niikei.github.io/erp-lab/#case-paid-invoice-dunned)から一件選び、基準日と照会先を記録する | 入金・消込・銀行照合のどこで食い違ったか、次に誰がどの証憑を確認するか |
| 独力で決算 | 月次試験と年度末試験を異なる証憑で解き、提出した帳簿を採点する | 総額・消込先・未払費用・外貨差額から、成立した処理と未解決の差異を特定する方法 |
| 復旧した帳簿の受入 | [支払翌日の復旧](book/recovery.typ)で復元点以降の三件を再処理し、銀行通知と買掛明細を照合する | FI と BASIS が業務再開を認める根拠。SAP のジョブログ、確定した支払伝票、銀行受付をどう区別するか |
| SAP 実機へ移る | [照会・訂正の実務編](book/field-guide.typ)の引継票に沿って、利用可能な SAP 練習環境で同じ問いを解く | 使ったアプリ ID、会社コード、元帳、権限、元伝票、処理結果を第三者に示す手順 |

[仕入先前払金の帳簿](https://niikei.github.io/erp-lab/lab/?case=supplier-advance&report=advances&day=2026-09-15)では、前払依頼、送金、請求への充当、残金の返還を別々に追える。仕入先の貸方票と前払の充当で費用がどう変わるかを確かめる。

[取消後の取引高](https://niikei.github.io/erp-lab/lab/?case=negative-posting&day=2027-01-31&report=posting-figures)では、二千四百円ずつの重複入力を二つの方法で取り消した。通常の取消とマイナス転記が、同じ期末残高と異なる借方・貸方取引高を生む理由を明細で調べられる。 [期間別残高の演習](https://niikei.github.io/erp-lab/play/academy.html?station=balance-desk)では、`FAGLB03` または `F0707A` で勘定・基準日・元帳を指定し、年度をまたいだ預金と費用の動きを元伝票までたどる。

年度決算では、各自の演習番号から、入荷金額、償却月数、外貨の期末・決済レート、電力費の見積りと実額を定める。「別の年度決算に挑戦」で新たな証憑と独立した帳簿が開く。12月と1月の転記を終えたら「年度決算を採点」で六項目の結果を確認できる。

## 4月を記帳する

mise、rustup と C コンパイラを用意する。SQLite は Rust のビルドに含まれる。リポジトリの先頭で以下を実行する。

```sh
mise trust
mise install
mise run erp init cycle.db
mise run erp run cycle.db cases/month-one.erp
mise run erp report cycle.db 2026-04-30 all
```

4月末の bank は **310,000円**、profit は **50,000円**。材料36,000円、仕掛品40,000円、製品60,000円が資産に残り、販売した五台の100,000円が cost of goods sold になる。全額未請求の部材216,000円は GR/IR に残る。別の端末から同じ DB を開いても再現できる。

```sh
mise run erp run cycle.db cases/month-two.erp
mise run erp report cycle.db 2026-05-03 aging
mise run erp trace cycle.db PAY-K
mise run erp account cycle.db 2026-04-30 1210
mise run erp report cycle.db 2026-04-30 audit
mise run erp report cycle.db 2026-04-30 cash-bridge
```

`account` は指定科目の明細、`trace` は指定伝票と参照元・後続伝票、`audit` は統制勘定・在庫・為替評価・固定資産と各補助明細の照合を返す。月次損益は当月初日から指定日まで、貸借対照表は指定日現在、試算表の取引高は設立から指定日までである。全コマンドは `mise run erp help` で確認できる。

## 一件ずつ試す

独立した新しい帳簿に最初の二件を記録する。

```sh
mise run erp init practice.db
mise run erp post practice.db 2026-04-01 CAP capital 300000
mise run erp post practice.db 2026-04-02 PK po CASTING KIT 12
mise run erp trace practice.db PK
```

日付は発生日順とし、同日には入力順を使う。同じ内容と ID の再送は記録済みとして返す。`run` は一行ずつ commit するので、途中の入力に誤りがあれば、訂正後に同じファイルを再送できる。単独明細の誤りを訂正する演習、同額の別請求に入金を割り当てた演習は、それぞれ別の新しい DB で4月から始める。

| 演習 | 4月の後に適用するファイル | 確認するもの |
| --- | --- | --- |
| 得意先を誤って入金 | [誤記帳](cases/wrong-customer.erp) → [反対仕訳と再転記](cases/correct-customer.erp) | bank は合っていても、得意先別残高が変わる |
| 同じ得意先の別請求を消込 | [誤消込](cases/wrong-clearing.erp) → [消込取消と再消込](cases/reset-clearing.erp) | 総額が同じでも、未消込の請求と支払期日が変わる |
| 最初の複式簿記 | [入門実験](lessons/first-journal.md) | `mise run demo 6000` は従来のメモリ上の二伝票だけを追う |

## FI 担当者の演習

[経理デスクの取引](cases/finance-desk.erp)では、発注参照のない修理費請求を計上し、支払を保留し、証憑が届いた後に支払う。別の得意先の入金では、入金消込を終えた後で手数料を見つけ、銀行明細一行に帳簿二件を照合する。別の帳簿で日付を変えて読み比べる。

```sh
mise run erp init desk.db
mise run erp run desk.db cases/finance-desk.erp
mise run erp report desk.db 2026-06-12 paylist
mise run erp report desk.db 2026-06-07 bank
mise run erp trace desk.db MATCH-02
```

従来の帳簿は `mise run erp init DB` でその場でスキーマを更新できる。

[貸方票と早期支払割引](cases/payment-differences.erp)、[製造差異](cases/production-variance.erp)、[USD 建て債権](cases/foreign-currency.erp)、[固定資産](cases/equipment.erp)にも独立した帳簿がある。同じ `init` と `run` で記帳し、`orders`、`fx`、`assets` で時点を変えて調べる。それぞれの金額、仕訳、手計算は[三つの評価実験](book/closing-labs.typ)にある。

[分割請求と支払保留](cases/partial-invoices.erp)では、発注十個・入荷十個・請求九個を `purchases` と `grir` で照合する。発注価格と標準原価の差、仕入請求時の差、許容率ちょうどの請求と超過した請求を別々に検算できる。[発注履歴の当番](https://niikei.github.io/erp-lab/play/academy.html?station=purchase-desk)で `ME23N PO-7 2026-07-31` を入力すると、入庫二件に残る六個の内訳を調べられる。[8月3日の発注履歴](https://niikei.github.io/erp-lab/lab/?case=partial-invoices&report=purchase-history&day=2026-08-03)

[入金と督促](cases/dunning.erp)では、同じ日に作った二つの督促案を比較する。一万円の入金が午後に判明したときに三万円の朝の案を使えるか、残余明細の期日と督促段階をどう引き継ぐかを、`dunning` と `dunning-history` で確かめる。

[税込と税抜の演習](cases/invoice-tax.erp)では、翌月に貸方票と早期支払割引が重なる。月ごとの `tax-summary` と全期間の `tax` から、売上税と控除可能な仕入税を原請求まで追える。

[年をまたぐ費用と残高繰越](cases/new-year-close.erp)では、12月末の見積りを1月に戻し、確定請求との差を証憑別に調べる。
`accruals` は戻入と確定請求への対応、`fiscal` と `carryforward` は当年度の試算表と期首残高の内訳を示す。

[基礎元帳と管理調整](cases/management-ledger.erp)では、同じ販売について 0L と MG の損益を比較する。
`report DB DATE income MG` は基礎元帳と管理調整の双方を含む。差額だけを `ledger-bridge` で確かめられる。

[銀行残高と財務諸表項目](cases/bank-presentation.erp)では、同じ勘定 1000 の貸方残20,000円が銀行借越に、翌月の借方残30,000円が預金に表示される。`fsv` で財務諸表、`fsv-map` で勘定別の割当てを確認できる。自分用に複製した[財務諸表バージョン](config/industrial-fsv.json)を変更し、帳簿を維持したまま表示を比較できる。 [12月末と1月4日の比較表](https://niikei.github.io/erp-lab/lab/?case=bank-presentation&report=fsv&day=2027-01-04&compare=2026-12-31)で L.OD の比較金額を選ぶと、12月末の元帳と家賃の伝票を照会できる。

月末は先に `mise run erp report cycle.db 2026-04-30 close-review` を読む。未処理の WIP は `close` の前に評価する。未着請求、支払保留、未照合の銀行明細、外貨評価や償却の漏れは、証憑・期日・対象期間を確かめる事項として表示する。[月末 WIP の反例](cases/month-end-wip.erp)では四台の未完成品の評価額を算定する。

## 初見の証憑で実技を試す

[月次決算の実技試験](exam/README.md)には銀行の明細、送金通知、仕入請求など九点の証憑がある。受講者は誤りのある9月末帳簿を読み、10月に訂正し、自分の伝票番号で締める。公開版では「月次試験を採点」で七項目の点数と再確認箇所が出る。端末版と共通の採点器が帳簿の写しを読み、残高・消込先・基準日の再現性を100点で評価する。SAP 上での操作・設定・権限を確認する演習経路は [FI の照会と訂正](book/field-guide.typ)に収録した。

応用試験では年末の外貨評価、仕入請求の保留、税、固定資産、電力費の見越しが同じ帳簿に重なる。自分用の証憑綴りを作り、日付順に処理する。金額と換算レートは演習ごとに変わる。

```sh
mise exec -- cargo build --locked --bin erp
python3 exam/year_end.py start .lab/winter
mise run erp serve .lab/winter/ledger.db 0
# .lab/winter/evidence.md に従って処理した後
python3 exam/year_end.py grade .lab/winter
```

## 仕入先への支払を決める

[支払案の照会当番](https://niikei.github.io/erp-lab/play/academy.html?station=payment-review)では、F6782 で保留の記録、F0770 で支払額と銀行の引落を照会する。通常業務でも `F110 HISTORY 支払案ID 基準日` から同じ証憑を開ける。

[4月の支払案](cases/payment-run.erp)では、一社の五請求を、期日、支払保留、貸方票、早期割引で選ぶ。2026-04-10に銀行から出る予定は118,200円である。予定額が零の三件を「保留」「次回の支払」「貸方票で消込済み」に分類し、どの伝票がその証拠になるかを調べる。

```sh
mise run erp init payment.db
mise run erp run payment.db cases/payment-run.erp
mise run erp report payment.db 2026-04-10 payment-history
mise run erp trace payment.db RUN 2026-04-10
```

## 電子銀行明細を取り込む

[明細表62番](cases/bank-opening.xml)と[63番](cases/bank-day.xml)は camt.053.001.08 の JPY 標本。二通とも XML Schema で検証済みである。口座は L001-JPY、各ファイルの明細表は一つ。二通目の 30,000 円の入金と 300 円の手数料は元帳側にすでにある。ブラウザの「決算レビュー」→「銀行明細ファイル」、または端末から照合できる。

```sh
mise run erp init feed.db
mise run erp run feed.db cases/bank-file-books.erp
mise run erp bank-file feed.db 2026-06-03 cases/bank-opening.xml post
mise run erp bank-file feed.db 2026-06-04 cases/bank-day.xml preview
mise run erp bank-file feed.db 2026-06-04 cases/bank-day.xml post
mise run erp report feed.db 2026-06-04 bank-files
```

同じ口座でも、通帳に載る日と利息の計算に使う日が異なる。F5175 では、日末の銀行記帳残高、起算日残高、利用可能残高を照会できる。利用可能額は銀行が明記した額か、記載がなく起算日残高から転記した額かを確かめる。[銀行の三つの残高を体験する](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=bank-balances) · [自分の口座で F5175 を開く](https://niikei.github.io/erp-lab/play/academy.html?tcode=F5175)

```sh
mise run erp init balances.db L001
mise run erp bank-file balances.db 2026-11-01 cases/treasury/bank-balances/103.xml post
mise run erp bank-file balances.db 2026-11-02 cases/treasury/bank-balances/104.xml post
mise run erp bank-balances balances.db 2026-11-02 2026-11-01
```

親会社の振込が既に銀行残高に含まれているかは、振込の参照と日付を使って確かめる。F5380 で資金照合を確認・解除し、F5399 で照合結果を考慮するプロファイルを保存できる。照合だけでは会社の預金勘定は動かない。F111 で引落を記帳した後にも同じ銀行残高を読み直せる。CLI の照会は `mise run erp cash-position DB YYYY-MM-DD`。[同額の二件を調べる演習](https://niikei.github.io/erp-lab/play/academy.html?mode=guide&station=cash-position) · [F5380 を開く](https://niikei.github.io/erp-lab/play/academy.html?tcode=F5380) · [F5399 を開く](https://niikei.github.io/erp-lab/play/academy.html?tcode=F5399)

## 移行を受け入れる前に

[3月末の旧帳簿](migration/legacy.json)と Rust の基準日抽出を DuckDB で照合する。六つの open items のうち、同じ得意先の同額請求二件を入れ替えた。G/L と取引先別件数・金額の一致を確かめた後で、どの請求の期日と証憑が違うかを調べる。第一の対応表は差異を報告して終了値1、原票に基づく第二の対応表は終了値0を返す。

```sh
mise run erp init cutover.db
mise run erp run cutover.db cases/cutover.erp
mise exec -- python3 migration/reconcile.py cutover.db migration/legacy.json migration/review-mapping.json
mise exec -- python3 migration/reconcile.py cutover.db migration/legacy.json migration/mapping.json
```

## 英語から、日本語から引く

クローンしたリポジトリの `output/reference.html` をブラウザで開くと、用語、症例、英日会話、SAP Fiori アプリをローカルで検索できる。分類を選ぶと該当件数が表示される。各項から典拠と教科書の該当ページに移動できる。たとえば [F2223](https://niikei.github.io/erp-lab/#app-f2223) から、消込取消の判断に要る証憑と帳簿での対応問題を引ける。

[入金済みなのに届く督促](https://niikei.github.io/erp-lab/#dialogue-wrong-invoice)では、得意先のメールに答えながら請求番号と消込先を突き合わせる。各会話は演習用の創作で、英語の発言に日本語訳を添えた。うち4組は SAP の公開資料に載るメッセージや例外 ID と対応し、英語の原文と出典を引ける。[F5 903 の例](https://niikei.github.io/erp-lab/#dialogue-period-queue)

英語の見出しと定義を正本とし、和訳と、同じ取引を扱う英語・日本語の用例、適用範囲、略語、典拠を添えた。[用語データ](book/terms.json) から教科書の巻末辞典と DuckDB を生成する。

```sh
mise exec -- duckdb -readonly book/dictionary.duckdb -c "SELECT english, japanese, definition FROM lookup('消込') LIMIT 6"
mise exec -- duckdb -readonly book/dictionary.duckdb -c "SELECT english, example_en, example_ja FROM lookup('residual item') LIMIT 1"
```

「支払済みなのに督促された」など十三の症状から、調べる証憑・判断の分岐・関連する用語も引ける。

```sh
mise exec -- duckdb -readonly book/dictionary.duckdb -c "SELECT symptom_ja, evidence_ja, decision_ja FROM lookup_case('督促')"
mise exec -- duckdb -readonly book/dictionary.duckdb -c "SELECT upper(key), english, evidence_ja FROM lookup_app('F2223')"
mise exec -- duckdb -readonly book/dictionary.duckdb -c "SELECT english, japanese FROM lookup_dialogue('M8147')"
mise exec -- duckdb -readonly book/dictionary.duckdb -c "SELECT station, title FROM article_practice WHERE anchor = 'app-mr11show'"
```

## 実装と SAP を照合する

会社コード L001・JPY・一倉庫・一段階の部品表を仮定する。支払期日は原則30暦日、明示の期日も指定できる。製造では標準原価を使い、入荷後の価格差は仕入請求を受けた期の差異に計上する。出荷は在庫と売上原価、請求は売掛金と売上を動かす。ケースでは引渡日と請求日を一致させている。

比較対象は **SAP S/4HANA Cloud Public Edition 2608.3 (HFC6)**。アプリ名・設定・生成伝票・照会先を公式資料に照らして記載した。商用テナントでの操作確認は行っていない。複数通貨や並行元帳など、資料と手計算で扱う発展問題には、Rust で実行できる取引との境界を記した。[SAP 照合章](book/sap.typ) · [Finance の発展問題](book/fi-reference.typ) · [論文・実装研究](book/research.typ)

## 原稿を組み、検算する

Rust と Typst は mise で管理する。証明には elan（Lean は `lean-toolchain` で固定）、教科書の生成には Python 3 を用いる。

```sh
mise run fmt
mise run check
mise run book
```

`check` は書式、Clippy、Rust のテスト、Lean の証明、配布用辞典と正本の照合を行う。`book` は空の DB に二か月を記帳し、実行結果を表に流して PDF を生成する。初回は SHA-256 を固定した Noto CJK フォント二つをダウンロードする。キャッシュは `target/book-fonts/` に置く。[フォントのライセンス](licenses/Noto-CJK.txt)

Chrome と npm がある環境では `mise run browser-check` で、財務諸表から元伝票への照会と、月次実技十伝票のシミュレーション・転記・採点までをブラウザ経由で再現する。演習用の一時 DB を使う。

[連続記帳・移行・ブラウザの検証記録](checks/RESULTS.md)には、九つの演習用 SQLite 帳簿と基準日ごとの観測を収めた。記録を取得すれば、自分の端末で元帳の移行、月末残高、同時実行後の伝票数をもう一度照合できる。

辞典の再構築は `mise run dictionary`。金額の独立検算、異常系と原子性、複数クライアントによる連続稼働の手順は、それぞれ[会計テスト](tests/accounting_oracle.rs)、[取引テスト](src/transaction_tests.rs)、[連続試験](checks/endurance.py)にある。

公開版の配信元は GitHub Pages の `gh-pages` ブランチである。`mise run book` と `mise run browser-lab-check` を通した `target/reading/` の内容を同ブランチのルートに置き、ルートの `.nojekyll` とともに公開する。
