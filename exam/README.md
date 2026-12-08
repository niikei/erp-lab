# 月次決算の実技試験

あなたは自転車組立会社 L001 の経理担当者である。9月の trial balance（試算表）は一致したが、銀行の明細と customer（得意先）の入金通知に照合の必要が生じた。既存の帳簿を読み、10月を訂正・締め処理する。金額はすべて JPY、税額は零である。

インストールなしで解く場合は[公開版の月次試験](https://niikei.github.io/erp-lab/lab/?case=monthly-exam)を開く。「月次試験の証憑綴り」を展開すると、以下と同じ九点の原資料が表示される。「月次試験を採点」を選ぶと、同じ採点器がブラウザ上で帳簿の写しを調べ、七項目の結果を返す。端末で再検算するときは「SQLite 帳簿を保存」を選ぶ。得られた `monthly-exam.db` を採点コマンドの提出ファイルに指定できる。

## 試験資料

[証憑綴り](evidence.csv) の9点が与件のすべてである。最初に原本の発行者・日付・金額・摘要を読み、何の journal entry（仕訳伝票）が必要かを紙に書く。試験用の新しいファイル名を選び、リポジトリ直下で帳簿を開く。

```sh
mise run erp init exam.db
mise run erp run exam.db exam/starter.erp
mise run erp report exam.db 2026-09-30 open
mise run erp account exam.db 2026-09-30 1000
mise run erp trace exam.db CLR-55
```

画面で解く場合は `mise run erp serve exam.db 0` を実行して、表示された番地を開く。伝票ごとに「転記をシミュレート」で予定仕訳や消込対象を調べ、「帳簿に転記」で同じ提出 DB に記録できる。

## 解くべき問い

1. 9月末の bank（預金）と trade receivables（売掛金）はいくらか。9月末に記録された未決済の invoice はどれか。入金通知と異なっている箇所を特定せよ。
2. 2026-10-02、重複した預金引落を reversal（反対仕訳）し、誤った clearing（消込）を訂正せよ。正しい預金入金をもう一度記帳すると、どの勘定を何円誤るか。
3. 2026-10-03の supplier invoice（仕入先請求書）を該当する入庫と対応させよ。2026-10-08の支払後、月末まで残る GR/IR clearing account の credit balance は何に対応するか。
4. 2026-10-04と5日の KAWA の請求・入金を資料の指示に従って処理せよ。両日で得意先の純残高が同一であり、open item（未決済明細）の件数が変わることを説明せよ。7日の SORA の入金も処理せよ。
5. 10月末を締め、9月末を再照会せよ。両月末の bank、得意先別未収額、仕入先別未払額、各月の profit を比較せよ。10月の損益が動いた理由を二つ挙げよ。

提出物は処理済みの SQLite DB 一つ。新しい伝票の ID は自分で決めてよい。9月の原記録と誤処理の履歴を保存すること。入力は各日付の昇順。同日内の独立した処理の順番は任意である。必要なら自分のイベント列をテキストに記述し、`mise run erp run exam.db PATH` で投入できる。

## 採点

```sh
mise exec -- cargo build --locked --bin erp
python3 exam/grade.py exam.db
```

採点には Python 3.9 以降（SQLite 3.37 以降）とビルド済みの `erp` を使う。`--erp PATH` で別のビルドを指定できる。提出 DB は読み取り専用で開き、再実行は一時 DB で行う。満点は100点。採点は保存された数値と履歴を評価する。文章による説明は、終了後に [解説と模範仕訳](answers/README.md) と照合する。試験自体の検証は `python3 exam/test_grade.py` で再現できる。
