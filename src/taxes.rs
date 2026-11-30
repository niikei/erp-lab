use crate::store::Posting;
use anyhow::{Result, bail, ensure};
use rusqlite::{OptionalExtension, params};

pub const REGISTER: &str = "SELECT d.day,t.doc,t.invoice,t.code,c.side,t.basis,c.rate_bps,
    t.net AS net_JPY,t.tax AS tax_JPY,t.net+t.tax AS gross_JPY FROM tax_items t
    JOIN documents d ON d.id=t.doc JOIN tax_codes c ON c.code=t.code WHERE d.day<=?1";

// Nonnegative ratio rounded once to the nearest yen, ties upward.
// Both factors are bounded by the maximum single invoice face of 1,000,000,000.
fn rounded(product: i64, divisor: i64) -> i64 {
    (product + divisor / 2) / divisor
}

pub fn invoice(p: &Posting<'_>, sale: bool, entered: i64, tax: &[&str]) -> Result<(i64, i64)> {
    let [code, basis] = tax else {
        ensure!(tax.is_empty(), "enter both tax code and NET or GROSS");
        return Ok((entered, entered));
    };
    let side = if sale { "output" } else { "input" };
    let rule: Option<(String, i64)> =
        p.db.query_row(
            "SELECT account,rate_bps FROM tax_codes WHERE code=?1 AND side=?2",
            [*code, side],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (account, rate) = rule.ok_or_else(|| anyhow::anyhow!("expected an {side} tax code"))?;
    let (net, amount) = match *basis {
        "NET" => (entered, rounded(entered * rate, 10000)),
        "GROSS" => {
            let amount = rounded(entered * rate, 10000 + rate);
            (entered - amount, amount)
        }
        _ => bail!("tax amount basis must be NET or GROSS"),
    };
    let gross = net + amount;
    ensure!(
        gross <= 1_000_000_000,
        "gross invoice exceeds the document limit"
    );
    p.db.execute(
        "INSERT INTO tax_items VALUES (?1,?1,?2,?3,?4,?5)",
        params![p.id, code, basis, net, amount],
    )?;
    p.line(&account, if sale { -amount } else { amount })?;
    Ok((net, gross))
}

/// Divide a price credit or cash discount between consideration and tax using
/// the original invoice's actual, rounded tax. Cumulative allocation assigns
/// the last yen exactly once when several reductions reach the invoice face.
pub fn reduction(p: &Posting<'_>, invoice: &str, gross: i64) -> Result<i64> {
    let original: Option<(String, String, String, i64, i64)> =
        p.db.query_row(
            "SELECT t.code,c.side,c.account,t.net+t.tax,t.tax FROM tax_items t
         JOIN tax_codes c ON c.code=t.code WHERE t.doc=?1 AND t.doc=t.invoice",
            [invoice],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()?;
    let Some((code, side, account, face, original_tax)) = original else {
        return Ok(gross);
    };
    let (prior_gross, prior_tax): (i64, i64) = p.db.query_row(
        "SELECT -coalesce(sum(net+tax),0),-coalesce(sum(tax),0) FROM tax_items
         WHERE invoice=?1 AND doc<>invoice",
        [invoice],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    ensure!(
        prior_gross + gross <= face,
        "reduction exceeds taxable invoice"
    );
    let allocated = rounded((prior_gross + gross) * original_tax, face) - prior_tax;
    let net = gross - allocated;
    p.db.execute(
        "INSERT INTO tax_items VALUES (?1,?2,?3,'REDUCTION',?4,?5)",
        params![p.id, invoice, code, -net, -allocated],
    )?;
    p.line(
        &account,
        if side == "output" {
            allocated
        } else {
            -allocated
        },
    )?;
    Ok(net)
}
