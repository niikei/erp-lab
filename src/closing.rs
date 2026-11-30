use crate::{assets, bank, factory, finance, fx, store::date};
use anyhow::Result;
use chrono::Datelike;
use rusqlite::Connection;
use std::fmt::Write;

pub fn review(db: &Connection, day: &str) -> Result<String> {
    let mut text = String::from("status\tcontrol\treference\tfinding\n");
    for row in factory::cost_reviews(db, day)? {
        if row.difference() != 0 {
            let action = if row.planned == row.finished {
                "settle-order"
            } else {
                "wip-value"
            };
            writeln!(
                text,
                "blocks close\tOrder valuation\t{}\tUnallocated {} JPY; {action}",
                row.job,
                row.difference()
            )?;
        }
    }
    let parsed = date(day)?;
    let end = parsed
        .succ_opt()
        .is_some_and(|next| next.month() != parsed.month());
    let mut stmt=db.prepare(&format!("SELECT tag,start_month,cost-residual,useful_months,accumulated FROM ({}) WHERE status='active'",assets::REGISTER))?;
    let mut rows = stmt.query([day])?;
    while let Some(r) = rows.next()? {
        let (tag, start, base, life, posted): (String, String, i64, i64, i64) =
            (r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?);
        let start = date(&format!("{start}-01"))?;
        let elapsed =
            (assets::period(parsed) - assets::period(start) + i64::from(end)).clamp(0, life);
        let short = base * elapsed / life - posted;
        if short > 0 {
            writeln!(
                text,
                "review\tDepreciation\t{tag}\t{short} JPY planned but not posted"
            )?;
        }
    }
    let mut stmt=db.prepare(&format!("SELECT doc,planned_reversal,estimate_JPY FROM ({}) WHERE reversal IS NULL AND planned_reversal<=?1",crate::year_end::REGISTER))?;
    for item in stmt.query_map([day], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)?,
        ))
    })? {
        let (doc, planned, amount) = item?;
        writeln!(
            text,
            "review\tAccrual reversal\t{doc}\t{amount} JPY still accrued; reversal planned {planned}"
        )?;
    }
    if end {
        let mut stmt=db.prepare(&format!("SELECT e.doc FROM ({}) e JOIN documents d ON d.id=e.doc WHERE d.day<>?1
            AND NOT EXISTS (SELECT 1 FROM valuations v JOIN documents vd ON vd.id=v.doc WHERE v.invoice=e.doc AND vd.day=?1)",fx::EXPOSURE))?;
        for doc in stmt.query_map([day], |r| r.get::<_, String>(0))? {
            writeln!(
                text,
                "review\tForeign receivable\t{}\tNo valuation rate recorded on key date",
                doc?
            )?;
        }
    }
    let mut stmt = db.prepare(&format!(
        "SELECT receipt,pending_invoice_JPY FROM ({})",
        crate::report::GRIR
    ))?;
    for row in stmt.query_map([day], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
        let (receipt, amount) = row?;
        writeln!(
            text,
            "review\tGR/IR\t{receipt}\t{amount} JPY received, supplier bill not yet recorded"
        )?;
    }
    let mut stmt=db.prepare(&format!("WITH latest AS (SELECT c.*,row_number() OVER(PARTITION BY item ORDER BY d.seq DESC) AS n FROM payment_controls c
        JOIN documents d ON d.id=c.doc WHERE d.day<=?1) SELECT o.doc,c.reason FROM ({}) o JOIN latest c ON c.item=o.doc
        WHERE o.account='2000' AND c.n=1 AND c.blocked=1 ORDER BY o.doc",finance::OPEN))?;
    for row in stmt.query_map([day], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
    })? {
        let (id, reason) = row?;
        writeln!(text, "review\tPayment block\t{id}\t{reason}")?;
    }
    let bank_data: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM bank_lines b JOIN documents d ON d.id=b.doc WHERE d.day<=?1)",
        [day],
        |r| r.get(0),
    )?;
    if bank_data {
        let mut stmt = db.prepare(&bank::unmatched())?;
        for row in stmt.query_map([day], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(3)?,
            ))
        })? {
            let (side, id, amount) = row?;
            writeln!(
                text,
                "review\tBank reconciliation\t{id}\t{side} line {amount} JPY is unmatched"
            )?;
        }
    } else {
        writeln!(
            text,
            "evidence needed\tBank reconciliation\t\tNo external statement lines supplied"
        )?;
    }
    Ok(text)
}
