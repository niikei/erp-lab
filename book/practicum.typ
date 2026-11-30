= 月次決算の実技試験 <practicum>

九月の最後の記帳を終えた朝、得意先 SORA から「支払った invoice（請求書）が未決済の一覧に載っている」と照会が来た。売掛金の総額は補助元帳の集計に一致している。会社 L001 の経理担当者として、証憑に基づき十月末までの帳簿を完成させよ。金額の単位は円とする。

#link("https://niikei.github.io/erp-lab/lab/?case=monthly-exam")[月次試験の帳簿]には、下表と同じ九点の証憑を綴じてある。任意の時点で「月次試験を採点」を選ぶと、帳簿の写しについて七項目の結果が得られる。年度決算には#link("https://niikei.github.io/erp-lab/lab/?case=year-end-17821")[別の証憑綴り]を用いる。演習番号を変えれば、担当者に届く単価・耐用月数・換算率から新たに検算できる。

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


== 年度決算の応用試験

十二月に受け取った四個分の請求書から、六個の入荷のうち何個を GR/IR に残すべきか。同じ月に生じた電力費は、別の供給者の一月四日の請求と結び付く。さらに測定器の償却と外貨債権の評価が同じ月の profit に入る。個別の処理が合うことを確認し、十二月の利益と一月の利益を分けて繰越額を求めよ。

```sh
python3 exam/year_end.py start .lab/winter --seed 43
mise run erp serve .lab/winter/ledger.db 0
python3 exam/year_end.py grade .lab/winter
```

最初のコマンドは、新しい課題の帳簿と証憑綴り `evidence.md` を同じディレクトリに作る。`--seed` を省略すれば別の設例を得る。十二月十日までの記録はすでにある。解く順序は、証憑の日付、十二月末の試算表、翌年一月末の試算表である。支払承認が届く前の仕入債務と、銀行の決済が済んだ後の債務とを区別して答えよ。

評価は、四個の仕入請求の税・保留・支払に20点、残る数量と在庫に15点、外貨債権と決済に15点、固定資産台帳に15点、未払費用に15点、二期の損益・繰越・再現に20点を与える。採点を終えた後、`python3 exam/year_end.py answer .lab/winter` で、その証憑の一解を表示できる。自分の番号と模範の番号が違っても、金額・日付・参照先を正しく記録した処理には同じ点が付く。
