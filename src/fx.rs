use crate::{
    finance,
    practice::voucher,
    store::{Posting, date, number},
};
use anyhow::{Result, bail, ensure};
use rusqlite::params;

// A quote of 149.1234 JPY/USD is held as 1,491,234. Store transaction currency
// in cents, multiply before dividing, round once to the nearest whole JPY.
fn quote(text: &str) -> Result<i64> {
    let (whole, fraction) = text.split_once('.').unwrap_or((text, ""));
    ensure!(
        !whole.is_empty()
            && whole.bytes().all(|b| b.is_ascii_digit())
            && fraction.len() <= 4
            && fraction.bytes().all(|b| b.is_ascii_digit())
            && !text.ends_with('.'),
        "rate needs 0..4 decimal places"
    );
    let integer: i64 = whole.parse()?;
    ensure!(integer <= 100000, "rate exceeds limit");
    let numerator: i64 = format!("{fraction:0<4}").parse()?;
    let scaled = integer * 10000 + numerator;
    ensure!(
        (1..=1_000_000_000).contains(&scaled),
        "rate must be positive and at most 100000"
    );
    Ok(scaled)
}

fn yen(cents: i64, rate: i64) -> i64 {
    (cents * rate + 500000) / 1000000
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("fx-invoice", [party, reference, doc_date, due, cents, rate]) => {
            ensure!(
                date(due)? >= date(doc_date)?,
                "due date precedes voucher date"
            );
            let cents = number(cents)?;
            let rate = quote(rate)?;
            let amount = yen(cents, rate);
            ensure!(amount > 0, "initial invoice rounds to zero JPY");
            voucher(p, "AR", party, reference, doc_date)?;
            p.pair("1100", "4000", amount)?;
            finance::item(p, "1100", party, amount)?;
            p.db.execute("INSERT INTO due_dates VALUES (?1,?2)", params![p.id, due])?;
            p.db.execute(
                "INSERT INTO fx_invoices VALUES (?1,?2,?3)",
                params![p.id, cents, rate],
            )?;
            Ok(())
        }
        ("fx-value" | "fx-receipt", [invoice, rate]) => {
            let (_, party, base) = finance::open(p.db, p.day, invoice)?;
            let (cents,previous):(i64,i64)=p.db.query_row("SELECT usd_cents,
                (SELECT coalesce(sum(delta),0) FROM valuations WHERE invoice=?1) FROM fx_invoices WHERE doc=?1",
                [invoice],|r|Ok((r.get(0)?,r.get(1)?)))?;
            let rate = quote(rate)?;
            let converted = yen(cents, rate);
            if kind == "fx-value" {
                let delta = converted - base - previous;
                p.pair("1110", "5400", delta)?;
                p.db.execute(
                    "INSERT INTO valuations VALUES (?1,?2,?3,?4)",
                    params![p.id, invoice, rate, delta],
                )?;
                p.link(invoice)
            } else {
                p.line("1000", converted)?;
                p.line("1100", -base)?;
                p.line("5410", base - converted)?;
                p.pair("5400", "1110", previous)?;
                p.db.execute(
                    "INSERT INTO fx_receipts VALUES (?1,?2,?3)",
                    params![p.id, invoice, rate],
                )?;
                finance::item(p, "1100", &party, -base)?;
                finance::consume(p, invoice)?;
                finance::consume(p, p.id)
            }
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}

// Foreign exposure is reconstructed from the last rate available on the key date,
// independently of the journal entries and the stored deltas used for settlement.
pub const EXPOSURE:&str="WITH available AS (
 SELECT f.doc,i.party,f.usd_cents,i.amount AS historical_JPY,
 coalesce((SELECT v.rate FROM valuations v JOIN documents d ON d.id=v.doc
 WHERE v.invoice=f.doc AND d.day<=?1 ORDER BY d.seq DESC LIMIT 1),f.initial_rate) AS rate
 FROM fx_invoices f JOIN items i ON i.doc=f.doc JOIN documents fd ON fd.id=f.doc
 WHERE fd.day<=?1 AND NOT EXISTS(SELECT 1 FROM fx_receipts r JOIN documents rd ON rd.id=r.doc
 WHERE r.invoice=f.doc AND rd.day<=?1))
 SELECT doc,party,usd_cents,historical_JPY,rate AS quote_x10000,(usd_cents*rate+500000)/1000000 AS carrying_JPY,
 (usd_cents*rate+500000)/1000000-historical_JPY AS adjustment_JPY FROM available ORDER BY doc";
