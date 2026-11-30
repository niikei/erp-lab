= 月次決算の実技試験 <practicum>

九月の最後の記帳を終えた朝、得意先 SORA から「支払った invoice（請求書）が未決済の一覧に載っている」と照会が来た。売掛金の総額は補助元帳の集計に一致している。会社 L001 の経理担当者として、証憑に基づき十月末までの帳簿を完成させよ。金額の単位は円とする。

== 引継帳簿と証憑

新しい DB 名を選び、リポジトリの先頭で次のように実行する。九月はすでに締めてある。銀行への入出金と invoice の消込は別の操作である。既存の journal entry（仕訳伝票）の ID は journal および trace で確認できる。

```sh
mise run erp init exam.db
mise run erp run exam.db exam/starter.erp
mise run erp report exam.db 2026-09-30 open
mise run erp trace exam.db CLR-55
```

次の表は本試験に付された証憑綴りである。issue date は証憑の発行日、reference は紙面の照合番号であり、受講者がこれから付ける伝票番号は任意とする。

#let files = csv("../exam/evidence.csv").slice(1)
#table(
  columns: (0.85fr, 1.1fr, 3.1fr),
  align: (left, left, left),
  inset: 4pt,
  table.header([Issue date], [Reference／発行者], [記載事項]),
  ..files
    .map(row => (
      [#row.at(0).slice(5)],
      [#row.at(1) #linebreak() #row.at(2)],
      [#row.at(3)],
    ))
    .flatten(),
)

== 課題

*一　期末残高と誤消込。*　九月末の bank（預金）と trade receivables（売掛金）を求めよ。SORA のどの invoice が未決済として残っていたか。A-55 の摘要と突き合わせ、誤りを一つの伝票に絞れ。九月末の bank と銀行の記録にも差がある。その理由を述べよ。

*二　訂正の記録。*　C-02 に従い、duplicate posting（二重記帳）に reversal（反対仕訳）を、誤った clearing（消込）に reset を適用せよ。十月二日の仕訳のうち、どれが bank を動かすか。すでに記帳した入金をもう一度記入した場合の誤差も求めよ。

*三　入庫と請求の照合。*　Supplier invoice（仕入先請求書）M-104 を入庫記録と突き合わせ、標準評価額との差額を求めよ。支払 D-88 を記帳し、月末に GR/IR clearing account（入庫・請求書受領仮勘定）に残る金額と、その根拠となる入庫番号を答えよ。

*四　同じ残高をもつ二つの状態。*　KAWA の open item（未決済明細）を十月四日と五日について列挙せよ。二日の間に件数がなぜ変わり、純残高がなぜ変わらないか。A-77 については、その入金で決済した invoice を特定せよ。

*五　決算。*　十月三十一日を締め、九月末と十月末の bank、得意先別の未収額、仕入先別の未払額、月ごとの profit を書き出せ。十月の profit をそれぞれ増減させた二つの journal entry を挙げよ。最後に、提出する DB を一度閉じて九月末を再び照会し、最初に控えた数値と比較せよ。

== 提出と採点

提出物は SQLite DB 一つである。次のコマンドでビルドと採点を行う。

```sh
mise exec -- cargo build --locked --bin erp
python3 exam/grade.py exam.db
```

100 点の内訳は、九月末の再現 15、二種類の訂正 20、仕入先・入庫照合 15、KAWA の二段階の入金処理 15、SORA の二回目の入金指定 15、十月の財務諸表 10、締めと履歴の再生成 10 である。採点器は提出 DB を読み取り専用で開く。入庫と請求、入金と invoice、誤った clearing とその reset の関係を確認する。さらに別の空の DB に履歴を二度読み込み、二重計上せず再生成できることを検査する。文章による説明は #link("https://github.com/niikei/erp-lab/tree/main/exam/answers")[模範解答と検算] と比較せよ。オフラインでは `exam/answers/README.md` に同じ解説がある。
