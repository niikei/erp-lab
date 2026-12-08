use crate::{
    discounts::{open_notes, quoted_discount},
    finance::OPEN,
    report::table,
    store::{self, Posting},
};
use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, Transaction, params};

pub fn paylist() -> String {
    format!(
        "WITH outstanding AS ({OPEN}), {}",
        include_str!("paylist.sql")
    )
}

// The selection freezes the source IDs as well as the prices. A replacement
// credit for the same amount is different evidence for the reviewing accountant.
#[derive(Debug, PartialEq, Eq)]
struct Choice {
    invoice: String,
    due: String,
    face: i64,
    credit: i64,
    notes: Vec<String>,
    control: Option<String>,
    terms: Option<String>,
    discount: i64,
    disposition: String,
}

impl Choice {
    fn selected(&self) -> bool {
        matches!(
            self.disposition.as_str(),
            "due-before-next-run" | "discount-expires" | "credit-offset"
        )
    }

    fn save(&self, p: &Posting<'_>) -> Result<()> {
        p.db.execute(
            "INSERT INTO payment_proposal_rows(proposal,invoice,due,face,credit,notes,control,terms,discount,disposition)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
            params![p.id,self.invoice,self.due,self.face,self.credit,serde_json::to_string(&self.notes)?,
                self.control,self.terms,self.discount,self.disposition])?;
        p.link(&self.invoice)?;
        for id in self.notes.iter().chain(&self.control).chain(&self.terms) {
            // A tolerance block can have the same ID as the supplier invoice.
            if id != &self.invoice {
                p.link(id)?;
            }
        }
        Ok(())
    }
}

fn review(db: &Connection, day: &str, supplier: &str, next: &str) -> Result<Vec<Choice>> {
    let selection = format!("SELECT doc,due,face_JPY,credit_JPY,status,
        (SELECT c.doc FROM payment_controls c JOIN documents d ON d.id=c.doc
         WHERE c.item=q.doc AND d.day<=?1 ORDER BY d.seq DESC LIMIT 1),
        (SELECT t.doc FROM discount_terms t JOIN documents d ON d.id=t.doc WHERE t.invoice=q.doc AND d.day<=?1)
        FROM ({}) q WHERE party=?2 ORDER BY doc",paylist());
    let mut stmt = db.prepare(&selection)?;
    let mut rows = stmt.query([day, supplier])?;
    let mut choices = Vec::new();
    while let Some(row) = rows.next()? {
        let invoice: String = row.get(0)?;
        let due: String = row.get(1)?;
        let face: i64 = row.get(2)?;
        let credit: i64 = row.get(3)?;
        let net = face - credit;
        let today = quoted_discount(db, &invoice, day, net)?;
        let later = quoted_discount(db, &invoice, next, net)?;
        let disposition = if row.get_ref(4)?.as_str()? == "blocked" {
            "blocked"
        } else if net == 0 {
            "credit-offset"
        } else if today == net {
            "review-rounding"
        } else if due.as_str() < next {
            "due-before-next-run"
        } else if today > later {
            "discount-expires"
        } else {
            "wait"
        };
        choices.push(Choice {
            notes: open_notes(db, day, &invoice)?
                .into_iter()
                .map(|(id, _)| id)
                .collect(),
            invoice,
            due,
            face,
            credit,
            control: row.get(5)?,
            terms: row.get(6)?,
            discount: today,
            disposition: disposition.into(),
        });
    }
    Ok(choices)
}

fn propose(p: &Posting<'_>, supplier: &str, next: &str) -> Result<()> {
    ensure!(
        store::date(next)? > store::date(p.day)?,
        "next run must follow the proposal date"
    );
    let choices = review(p.db, p.day, supplier, next)?;
    ensure!(
        !choices.is_empty(),
        "supplier has no open invoices to review"
    );
    p.db.execute(
        "INSERT INTO payment_proposals VALUES (?1,?2,?3)",
        [p.id, supplier, next],
    )?;
    for choice in choices {
        choice.save(p)?;
    }
    Ok(())
}

fn saved(db: &Connection, proposal: &str) -> Result<Vec<Choice>> {
    let mut stmt = db.prepare(
        "SELECT invoice,due,face,credit,notes,control,terms,discount,disposition
        FROM payment_proposal_rows WHERE proposal=?1 ORDER BY invoice",
    )?;
    let mut rows = stmt.query([proposal])?;
    let mut choices = Vec::new();
    while let Some(r) = rows.next()? {
        choices.push(Choice {
            invoice: r.get(0)?,
            due: r.get(1)?,
            face: r.get(2)?,
            credit: r.get(3)?,
            notes: serde_json::from_str(r.get_ref(4)?.as_str()?)?,
            control: r.get(5)?,
            terms: r.get(6)?,
            discount: r.get(7)?,
            disposition: r.get(8)?,
        });
    }
    Ok(choices)
}

fn execute(tx: &Transaction<'_>, p: &Posting<'_>, proposal: &str) -> Result<()> {
    let (issued,supplier,next):(String,String,String)=tx.query_row(
        "SELECT d.day,supplier,next_run FROM payment_proposals p JOIN documents d ON d.id=p.doc WHERE p.doc=?1",
        [proposal],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
    ensure!(
        p.day == issued,
        "prepare a new proposal for the payment date"
    );
    let choices = saved(tx, proposal)?;
    ensure!(
        choices == review(tx, p.day, &supplier, &next)?,
        "stale payment proposal; prepare a new proposal"
    );
    ensure!(
        choices.iter().any(Choice::selected),
        "payment proposal has no selected invoices"
    );
    tx.execute("INSERT INTO payment_runs VALUES (?1,?2)", [p.id, proposal])?;
    p.link(proposal)?;
    for (ordinal, choice) in choices.iter().filter(|c| c.selected()).enumerate() {
        let mut child = format!("{}.{}", p.id, ordinal + 1);
        if child.len() > 64 {
            let sequence: i64 =
                tx.query_row("SELECT seq FROM documents WHERE id=?1", [p.id], |r| {
                    r.get(0)
                })?;
            child = format!("PAY.{sequence}.{}", ordinal + 1);
        }
        let cash = (choice.face - choice.credit - choice.discount).to_string();
        let mut tokens = vec![
            p.day,
            child.as_str(),
            if choice.discount > 0 {
                "discount-pay"
            } else {
                "pay"
            },
            &choice.invoice,
        ];
        if choice.discount > 0 {
            tokens.push(&cash);
        }
        tokens.extend(choice.notes.iter().map(String::as_str));
        ensure!(
            store::apply(tx, &tokens)?,
            "payment document {child} already exists"
        );
        tx.execute(
            "INSERT INTO payment_run_entries VALUES (?1,?2,?3)",
            [p.id, &choice.invoice, &child],
        )?;
        tx.execute("INSERT INTO links VALUES (?1,?2)", [&child, p.id])?;
    }
    Ok(())
}

const DISPLAY: &str = "r.invoice,r.due,r.face AS face_JPY,r.credit AS credit_JPY,
    r.discount AS offered_discount_JPY,r.disposition,
    CASE WHEN r.disposition IN ('due-before-next-run','discount-expires','credit-offset')
         THEN r.face-r.credit-r.discount ELSE 0 END AS proposed_cash_JPY";

const HISTORY_COLUMNS: &str = "day,proposal,supplier,next_run,invoice,due,face_JPY,credit_JPY,offered_discount_JPY,disposition,proposed_cash_JPY,block_doc,terms_doc,payment";

fn proposal_history() -> String {
    format!(
        "SELECT d.seq,d.day,r.proposal,p.supplier,p.next_run,{DISPLAY},
        r.control AS block_doc,r.terms AS terms_doc,e.payment,r.notes AS offset_docs,
        c.reason AS control_reason,b.doc AS payment_run
        FROM payment_proposal_rows r JOIN payment_proposals p ON p.doc=r.proposal
        JOIN documents d ON d.id=p.doc LEFT JOIN payment_controls c ON c.doc=r.control
        LEFT JOIN (SELECT u.* FROM payment_runs u JOIN documents x ON x.id=u.doc WHERE x.day<=?1) b
            ON b.proposal=p.doc
        LEFT JOIN payment_run_entries e ON e.run=b.doc AND e.invoice=r.invoice
        WHERE d.day<=?1"
    )
}

pub fn history(db: &Connection, day: &str) -> Result<String> {
    table(
        db,
        &format!(
            "SELECT {HISTORY_COLUMNS} FROM ({}) ORDER BY seq,invoice",
            proposal_history()
        ),
        [day],
    )
}

pub fn evidence(db: &Connection, day: &str) -> Result<String> {
    table(
        db,
        &format!(
            "WITH h AS ({}), bank AS ({})
        SELECT {HISTORY_COLUMNS},offset_docs,control_reason,payment_run,
        book.signed_JPY AS book_movement_JPY,statement.doc AS bank_line,
        statement.reference AS bank_reference,statement.signed_JPY AS bank_amount_JPY,
        statement.match_id FROM h
        LEFT JOIN bank book ON book.side='book' AND book.doc=h.payment
        LEFT JOIN bank statement ON statement.side='bank' AND statement.match_id<>''
            AND statement.match_id=book.match_id ORDER BY h.seq,h.invoice",
            proposal_history(),
            crate::bank::evidence()
        ),
        [day],
    )
}

pub fn preview(db: &Connection, id: &str) -> Result<String> {
    table(
        db,
        &format!(
            "SELECT {DISPLAY} FROM payment_proposal_rows r WHERE r.proposal=?1
        OR r.proposal=(SELECT proposal FROM payment_runs WHERE doc=?1) ORDER BY r.invoice"
        ),
        [id],
    )
}

pub fn apply(tx: &Transaction<'_>, p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("pay-propose", [supplier, next]) => propose(p, supplier, next),
        ("pay-run", [proposal]) => execute(tx, p, proposal),
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
