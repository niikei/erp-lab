use crate::{
    finance::{self, OPEN},
    practice,
    store::{Posting, date, number},
};
use anyhow::{Result, bail, ensure};
use chrono::Days;
use rusqlite::params;
use std::collections::BTreeSet;

fn invoice_kind(p: &Posting<'_>, invoice: &str) -> Result<String> {
    Ok(p.db
        .query_row("SELECT kind FROM documents WHERE id=?1", [invoice], |r| {
            r.get(0)
        })?)
}

fn adjustments_account(kind: &str) -> Result<&'static str> {
    match kind {
        "invoice" | "ar-invoice" => Ok("4000"),
        "ap-invoice" => Ok("5100"),
        "bill" | "bill-part" => Ok("5200"),
        _ => bail!(
            "credit notes and discount terms require a domestic sale or operating purchase invoice"
        ),
    }
}

fn note(
    p: &Posting<'_>,
    invoice: &str,
    reference: &str,
    doc_date: &str,
    value: &str,
) -> Result<()> {
    let (account, party, face) = finance::open(p.db, p.day, invoice)?;
    let kind = invoice_kind(p, invoice)?;
    let account_for_adjustment = adjustments_account(&kind)?;
    let amount = number(value)?;
    let credited: i64 = p.db.query_row(
        "SELECT coalesce(sum(abs(i.amount)),0) FROM invoice_offsets c
      JOIN items i ON i.doc=c.doc WHERE c.invoice=?1",
        [invoice],
        |r| r.get(0),
    )?;
    ensure!(
        amount <= face.abs() - credited,
        "credit exceeds remaining invoice face amount"
    );
    let signed = if face > 0 { -amount } else { amount };
    practice::voucher(
        p,
        if face > 0 { "AR-CREDIT" } else { "AP-CREDIT" },
        &party,
        reference,
        doc_date,
    )?;
    p.line(&account, signed)?;
    let net = crate::taxes::reduction(p, invoice, amount)?;
    p.line(account_for_adjustment, face.signum() * net)?;
    finance::item(p, &account, &party, signed)?;
    p.db.execute(
        "INSERT INTO credit_notes VALUES (?1,?2)",
        params![p.id, invoice],
    )?;
    p.link(invoice)
}

fn terms(p: &Posting<'_>, invoice: &str, baseline: &str, tiers: &[&str]) -> Result<()> {
    ensure!(
        matches!(tiers.len(), 2 | 4),
        "specify one or two pairs of DAYS BPS"
    );
    finance::open(p.db, p.day, invoice)?;
    adjustments_account(&invoice_kind(p, invoice)?)?;
    let start = date(baseline)?;
    let due: String =
        p.db.query_row("SELECT due FROM maturities WHERE doc=?1", [invoice], |r| {
            r.get(0)
        })?;
    let due = date(&due)?;
    p.db.execute(
        "INSERT INTO discount_terms VALUES (?1,?2,?3)",
        params![p.id, invoice, baseline],
    )?;
    let mut previous = None;
    for [days, rate] in tiers.as_chunks::<2>().0 {
        let days: u64 = days.parse()?;
        ensure!(days <= 3650, "discount period exceeds ten years");
        let last = start
            .checked_add_days(Days::new(days))
            .ok_or_else(|| anyhow::anyhow!("date overflow"))?;
        let rate = number(rate)?;
        ensure!(
            rate < 10000 && last <= due,
            "discount must be below 100% with deadline on or before due date"
        );
        if let Some((prior, prior_rate)) = previous {
            ensure!(
                prior < last && prior_rate > rate,
                "later tier must have a later deadline and a lower rate"
            );
        }
        p.db.execute(
            "INSERT INTO discount_tiers VALUES (?1,?2,?3)",
            params![p.id, last.to_string(), rate],
        )?;
        previous = Some((last, rate));
    }
    p.link(invoice)
}

/// Contractual discount at a specified date, before checking that the resulting
/// cash is a positive whole-yen payment. A zero rate also covers invoices without terms.
pub fn quoted_discount(
    db: &rusqlite::Connection,
    invoice: &str,
    day: &str,
    net: i64,
) -> Result<i64> {
    let rate: i64 = db.query_row(
        "SELECT coalesce((SELECT b.basis_points FROM discount_tiers b JOIN discount_terms t ON t.doc=b.terms
          WHERE t.invoice=?1 AND t.baseline<=?2 AND b.last_day>=?2 ORDER BY b.last_day LIMIT 1),0)",
        params![invoice, day], |r| r.get(0))?;
    Ok(((i128::from(net) * i128::from(rate) + 5000) / 10000) as i64)
}

pub fn open_notes(
    db: &rusqlite::Connection,
    day: &str,
    invoice: &str,
) -> Result<Vec<(String, i64)>> {
    let query = format!(
        "SELECT c.doc,o.amount FROM invoice_offsets c JOIN ({OPEN}) o ON o.doc=c.doc WHERE c.invoice=?2 ORDER BY c.doc"
    );
    let mut stmt = db.prepare(&query)?;
    Ok(stmt
        .query_map(params![day, invoice], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?)
}

fn settlement(
    p: &Posting<'_>,
    invoice: &str,
    notes: &[&str],
    receipt: bool,
    actual: Option<&str>,
) -> Result<()> {
    let (account, party, face) = finance::open(p.db, p.day, invoice)?;
    if receipt {
        ensure!(account == "1100" && face > 0, "expected a customer invoice");
        let partial: bool = p.db.query_row(
            &format!(
                "SELECT EXISTS(SELECT 1 FROM ({OPEN}) o
          JOIN documents d ON d.id=o.doc JOIN links l ON l.doc=o.doc
          WHERE d.kind='cash' AND l.source=?2)"
            ),
            params![p.day, invoice],
            |r| r.get(0),
        )?;
        ensure!(
            !partial,
            "a referenced partial payment is still open; review before recording additional cash"
        );
    } else {
        ensure!(
            account == "2000" && face < 0,
            "expected an open supplier invoice"
        );
        ensure!(
            !practice::blocked(p, invoice)?,
            "invoice is blocked for payment"
        );
    }
    let open_notes = open_notes(p.db, p.day, invoice)?;
    let base = face.abs()
        - open_notes
            .iter()
            .map(|(_, amount)| amount.abs())
            .sum::<i64>();
    let needed: BTreeSet<_> = open_notes.into_iter().map(|(id, _)| id).collect();
    let provided: BTreeSet<_> = notes.iter().map(|id| (*id).to_string()).collect();
    ensure!(
        provided.len() == notes.len() && provided == needed,
        "specify each open credit note or applied advance of this invoice exactly once: {needed:?}"
    );
    let discount = if let Some(actual) = actual {
        let amount = quoted_discount(p.db, invoice, p.day, base)?;
        ensure!(
            amount > 0 && amount < base,
            "no usable discount tier applies on {}: rounded discount must be between zero and the open amount",
            p.day
        );
        ensure!(
            number(actual)? == base - amount,
            "actual cash differs from contractual net {}",
            base - amount
        );
        amount
    } else {
        0
    };
    if base > 0 {
        let sign = face.signum();
        if receipt {
            p.line("1000", base - discount)?;
            p.line(&account, -base)?;
        } else {
            p.line(&account, base)?;
            p.line("1000", -(base - discount))?;
        }
        if discount > 0 {
            let net_discount = crate::taxes::reduction(p, invoice, discount)?;
            p.line(
                adjustments_account(&invoice_kind(p, invoice)?)?,
                sign * net_discount,
            )?;
            let terms: String = p.db.query_row(
                "SELECT doc FROM discount_terms WHERE invoice=?1",
                [invoice],
                |r| r.get(0),
            )?;
            p.link(&terms)?;
        }
        finance::item(p, &account, &party, -sign * base)?;
        finance::consume(p, p.id)?;
    }
    finance::consume(p, invoice)?;
    for note in notes {
        finance::consume(p, note)?;
    }
    Ok(())
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("credit-note", [invoice, reference, doc_date, value]) => {
            note(p, invoice, reference, doc_date, value)
        }
        ("terms", [invoice, baseline, tiers @ ..]) => terms(p, invoice, baseline, tiers),
        ("pay", [bill, notes @ ..]) => settlement(p, bill, notes, false, None),
        ("discount-pay" | "discount-receive", [invoice, actual, notes @ ..]) => {
            settlement(p, invoice, notes, kind == "discount-receive", Some(actual))
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
