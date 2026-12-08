#import "style.typ": accent, sans
#v(1em)
#text(font: sans, size: 16pt, fill: accent, weight: "bold")[本書の使い方]
#v(0.4em)

初めて会計を学ぶ読者は、#link(<foundations>)[勘定の左右]で二つの取引を紙に記入し、4月末の決算までを順に読むとよい。製造を担当する読者には、完成した八台、売った五台、残った三台をそれぞれの伝票に結び付けるのがよい出発点である。#link(<case-plant-distribution>)[工場共通費]では同じ一枚の支払証憑を部門別に読み直す。

経理の照会を受けたときは、#link(<symptom-index>)[症状索引]から入る。たとえば「支払ったのに督促が来た」という一文から分かるのは、得意先と自社の認識が食い違うことまでである。#link(<matching-graph>)[どの請求を消したか]の二枚の図を比較し、最初に照会すべき番号を決めよ。英語の用語、伝票番号、基準日を一緒に控えると、#link(<dictionary>)[辞典]から相手のいう取引を引き直せる。

自分の理解を試すには、#link(<practicum>)[月次試験の証憑]から始める。各処理で、転記前の予想額と転記後の実際額、差が出たときに戻る明細番号を一行に記す。#link(<case-payment-recovery>)[復旧の受入]では、帳簿の外にある銀行通知と買掛担当の控えも要る。

*日付の読み方.*　演習の伝票日付・転記日・基準日は西暦の `YYYY-MM-DD` で表す。たとえば `2026-07-31` は2026年7月の最終日である。日数で指定する支払条件「30日以内」の30は経過日数を表す。SAP S/4HANA Cloud Public Edition の業務ユーザー設定で、この書式は `DateFormatCode` の `6` に当たる。実機の表示は利用者の設定による。#link("https://help.sap.com/docs/SAP_S4HANA_CLOUD/f1531d40f450474dbf95f0404cb62007/640fb5fa26664a7486de073b1882405c.html")[SAP Help · DateFormatCode]

*帳簿を開く.*　#link("https://niikei.github.io/erp-lab/lab/")[公開演習の帳簿]で4月末の仕掛品を選ぶと、残高の内訳が出る。演習帳簿はブラウザに保存される。「SQLite 帳簿を保存」で取り出したファイルは、端末でも照会できる。手元で始めるには、ソース一式を取得し、先頭で `mise trust`、`mise install`、`mise run workbench` を順に実行する。7月の配賦だけを再現するには `mise run case plant-services` とする。

#link("https://github.com/niikei/erp-lab")[実装・証憑・解答]　／　#link("https://rawcdn.githack.com/niikei/erp-lab/academy-v2.4/output/reference.html")[用語・症状・会話の検索版]
