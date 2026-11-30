use crate::{
    finance::{self, OPEN},
    report::table,
    store::Posting,
};
use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, params};

const ROWS: &str = "party,item,origin,due,outstanding_JPY,credit_JPY,days_overdue,level,previous_notice,block_doc,disposition";
const CREDITS: &str = "SELECT doc FROM outstanding WHERE account='1100' AND party=?2 AND amount<0";

fn review() -> String {
    format!(
        "WITH outstanding AS ({OPEN}), {}",
        include_str!("dunning_review.sql")
    )
}

pub fn current(db: &Connection, day: &str) -> Result<String> {
    table(db, &format!("{} ORDER BY party,due,item", review()), [day])
}

pub fn history(db: &Connection, day: &str) -> Result<String> {
    table(
        db,
        "SELECT p.day,r.proposal,r.party,r.item,r.due,r.outstanding_JPY,r.credit_JPY,
        r.level,r.disposition,r.previous_notice,r.block_doc,
        CASE WHEN r.disposition='eligible' AND d.day<=?1 THEN n.doc END AS notice
        FROM dunning_rows r JOIN documents p ON p.id=r.proposal
        LEFT JOIN dunning_notices n ON n.proposal=r.proposal LEFT JOIN documents d ON d.id=n.doc
        WHERE p.day<=?1 ORDER BY p.seq,r.item",
        [day],
    )
}

pub fn preview(db: &Connection, id: &str) -> Result<String> {
    table(
        db,
        "SELECT item,disposition,level,outstanding_JPY,credit_JPY FROM dunning_rows
        WHERE proposal=?1 OR (proposal=(SELECT proposal FROM dunning_notices WHERE doc=?1)
        AND disposition='eligible')
        UNION ALL SELECT l.source,CASE WHEN h.blocked THEN 'item-block' ELSE 'block-released' END,
        NULL,NULL,NULL FROM dunning_controls h JOIN links l ON l.doc=h.doc WHERE h.doc=?1
        ORDER BY item",
        [id],
    )
}

fn control(p: &Posting<'_>, item: &str, reason: &str, blocked: bool) -> Result<()> {
    let (account, _, amount) = finance::open(p.db, p.day, item)?;
    ensure!(
        account == "1100" && amount > 0,
        "expected an open receivable"
    );
    let (origin, old): (String, bool) = p.db.query_row(
        "SELECT m.origin,coalesce((SELECT c.blocked FROM dunning_controls c JOIN documents d ON d.id=c.doc
        WHERE c.origin=m.origin ORDER BY d.seq DESC LIMIT 1),0) FROM maturities m WHERE m.doc=?1",
        [item], |r| Ok((r.get(0)?,r.get(1)?)))?;
    ensure!(old != blocked, "dunning block already has that status");
    p.db.execute(
        "INSERT INTO dunning_controls VALUES (?1,?2,?3,?4)",
        params![p.id, origin, blocked, reason],
    )?;
    p.link(item)
}

fn propose(p: &Posting<'_>, party: &str) -> Result<()> {
    p.db.execute(
        "INSERT INTO dunning_proposals VALUES (?1,?2)",
        [p.id, party],
    )?;
    let rows = p.db.execute(
        &format!(
            "INSERT INTO dunning_rows(proposal,{ROWS}) SELECT ?3,{ROWS} FROM ({}) WHERE party=?2",
            review()
        ),
        params![p.day, party, p.id],
    )?;
    ensure!(rows > 0, "customer has no outstanding invoices to review");
    p.db.execute(&format!(
        "INSERT INTO links WITH outstanding AS ({OPEN}) SELECT ?3,doc FROM ({CREDITS})
         UNION SELECT ?3,item FROM dunning_rows WHERE proposal=?3
         UNION SELECT ?3,block_doc FROM dunning_rows WHERE proposal=?3 AND block_doc IS NOT NULL
         UNION SELECT ?3,previous_notice FROM dunning_rows WHERE proposal=?3 AND previous_notice IS NOT NULL"),
        params![p.day,party,p.id])?;
    Ok(())
}

fn record_notice(p: &Posting<'_>, proposal: &str) -> Result<()> {
    let (day,party): (String,String) = p.db.query_row(
        "SELECT d.day,p.party FROM dunning_proposals p JOIN documents d ON d.id=p.doc WHERE p.doc=?1",
        [proposal], |r|Ok((r.get(0)?,r.get(1)?)))?;
    ensure!(day == p.day, "create a proposal for this notice date");
    let unchanged: bool = p.db.query_row(&format!(
        "WITH current AS (SELECT {ROWS} FROM ({}) WHERE party=?2),
         saved AS (SELECT {ROWS} FROM dunning_rows WHERE proposal=?3),
         outstanding AS ({OPEN}), credits AS ({CREDITS}),
         prior_credits AS (SELECT l.source FROM links l JOIN items i ON i.doc=l.source WHERE l.doc=?3 AND i.amount<0)
         SELECT EXISTS(SELECT 1 FROM saved WHERE disposition='eligible')
         AND NOT EXISTS(SELECT * FROM current EXCEPT SELECT * FROM saved)
         AND NOT EXISTS(SELECT * FROM saved EXCEPT SELECT * FROM current)
         AND NOT EXISTS(SELECT * FROM credits EXCEPT SELECT * FROM prior_credits)
         AND NOT EXISTS(SELECT * FROM prior_credits EXCEPT SELECT * FROM credits)",review()),
        params![p.day,party,proposal], |r|r.get(0))?;
    ensure!(
        unchanged,
        "proposal has no eligible items or is stale; inspect a new proposal"
    );
    p.db.execute(
        "INSERT INTO dunning_notices VALUES (?1,?2)",
        [p.id, proposal],
    )?;
    p.link(proposal)
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("dun-block" | "dun-release", [item, reason]) => {
            control(p, item, reason, kind == "dun-block")
        }
        ("dun-propose", [party]) => propose(p, party),
        ("dun-notice", [proposal]) => record_notice(p, proposal),
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
