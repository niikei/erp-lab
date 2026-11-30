use std::{env, process::ExitCode};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Account {
    Bank,
    Receivable,
    Sales,
}

impl Account {
    fn label(self) -> &'static str {
        match self {
            Self::Bank => "普通預金",
            Self::Receivable => "売掛金",
            Self::Sales => "売上高",
        }
    }
}

#[derive(Clone, Copy)]
enum Side {
    Debit,
    Credit,
}

#[derive(Clone, Copy)]
struct Line(Account, Side, u64);

impl Line {
    fn signed(self) -> i128 {
        let amount = i128::from(self.2);
        match self.1 {
            Side::Debit => amount,
            Side::Credit => -amount,
        }
    }
}

struct Document {
    memo: &'static str,
    lines: Vec<Line>,
}

#[derive(Default)]
struct Ledger {
    documents: Vec<Document>,
}

impl Ledger {
    fn post(&mut self, doc: Document) -> Result<(), String> {
        if doc.lines.len() < 2 || doc.lines.iter().any(|line| line.2 == 0) {
            return Err("正の金額の明細が2行以上必要です".into());
        }
        let difference: i128 = doc.lines.iter().map(|line| line.signed()).sum();
        if difference != 0 {
            return Err(format!("貸借差額が {difference} 円あります（借方 − 貸方）"));
        }
        self.documents.push(doc);
        Ok(())
    }

    fn balance(&self, account: Account) -> i128 {
        self.documents
            .iter()
            .flat_map(|doc| &doc.lines)
            .filter(|line| line.0 == account)
            .map(|line| line.signed())
            .sum()
    }

    fn show(&self) {
        let doc = self.documents.last().expect("called after posting");
        println!("\n伝票 {:03}　{}", self.documents.len(), doc.memo);
        for Line(account, side, amount) in &doc.lines {
            let side = match side {
                Side::Debit => "借",
                Side::Credit => "貸",
            };
            println!("  {side}　{}　{amount} 円", account.label());
        }
        println!(
            "残高　普通預金 {} 円 ／ 売掛金 {} 円 ／ 売上高 {} 円（貸方）",
            self.balance(Account::Bank),
            self.balance(Account::Receivable),
            -self.balance(Account::Sales)
        );
    }
}

fn sale() -> Document {
    use {Account::*, Side::*};
    Document {
        memo: "サービスを提供し、代金を後日受け取る",
        lines: vec![Line(Receivable, Debit, 10000), Line(Sales, Credit, 10000)],
    }
}

fn receipt(amount: u64) -> Document {
    use {Account::*, Side::*};
    Document {
        memo: "代金が普通預金に入金された",
        lines: vec![Line(Bank, Debit, amount), Line(Receivable, Credit, amount)],
    }
}

fn run() -> Result<(), String> {
    let mut args = env::args().skip(1);
    let amount = args
        .next()
        .unwrap_or_else(|| "10000".into())
        .parse::<u64>()
        .map_err(|_| "入金額は円単位の整数で指定してください")?;
    if args.next().is_some() || !(1..=10000).contains(&amount) {
        return Err("この設問では入金額を 1〜10000 円で一つ指定してください".into());
    }
    println!("会社コード L001 ／ JPY ／ 期首残高ゼロ");
    let mut ledger = Ledger::default();
    for doc in [sale(), receipt(amount)] {
        ledger.post(doc)?;
        ledger.show();
    }
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use {Account::*, Side::*};

    #[test]
    fn partial_receipt_preserves_revenue() {
        let mut ledger = Ledger::default();
        ledger.post(sale()).unwrap();
        assert_eq!(
            (
                ledger.balance(Bank),
                ledger.balance(Receivable),
                ledger.balance(Sales)
            ),
            (0, 10000, -10000)
        );
        ledger.post(receipt(6000)).unwrap();
        assert_eq!(
            (
                ledger.balance(Bank),
                ledger.balance(Receivable),
                ledger.balance(Sales)
            ),
            (6000, 4000, -10000)
        );
    }

    #[test]
    fn rejected_documents_leave_the_journal_intact() {
        let mut ledger = Ledger::default();
        ledger.post(sale()).unwrap();
        for lines in [
            vec![],
            vec![Line(Bank, Debit, 1)],
            receipt(0).lines,
            vec![Line(Bank, Debit, 10000), Line(Receivable, Credit, 9999)],
        ] {
            assert!(
                ledger
                    .post(Document {
                        memo: "入力誤り",
                        lines
                    })
                    .is_err()
            );
        }
        assert_eq!(ledger.documents.len(), 1);
        assert_eq!(ledger.balance(Bank), 0);
    }

    #[test]
    fn a_balanced_but_misclassified_entry_passes() {
        let mut ledger = Ledger::default();
        ledger.post(sale()).unwrap();
        ledger
            .post(Document {
                memo: "入金を再び売上にした誤仕訳",
                lines: vec![Line(Bank, Debit, 10000), Line(Sales, Credit, 10000)],
            })
            .unwrap();
        assert_eq!(ledger.balance(Receivable), 10000);
        assert_eq!(ledger.balance(Sales), -20000);
    }
}
