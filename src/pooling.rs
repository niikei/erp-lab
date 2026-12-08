use crate::{
    practice::voucher,
    store::{Posting, number},
};
use anyhow::{Result, bail, ensure};
use rusqlite::{OptionalExtension, params};

// Links identify the original principal even when two loans have the same
// counterparty and amount. A later repayment must not change a past key date.
pub const LOANS: &str = "WITH repayments AS (
 SELECT k.source,sum(abs(l.amount)) AS returned
 FROM links k JOIN documents d ON d.id=k.doc JOIN lines l ON l.doc=d.id AND l.account='1000'
 WHERE d.kind IN ('pool-repay','pool-collect') AND d.day<=?1 GROUP BY k.source
) SELECT d.id AS loan,d.kind AS original_action,v.party AS counterparty,v.reference AS bank_reference,
 abs(l.amount) AS principal_JPY,coalesce(r.returned,0) AS returned_JPY,
 abs(l.amount)-coalesce(r.returned,0) AS outstanding_principal_JPY
 FROM documents d JOIN vouchers v ON v.doc=d.id JOIN lines l ON l.doc=d.id AND l.account='1000'
 LEFT JOIN repayments r ON r.source=d.id WHERE d.kind IN ('pool-lend','pool-borrow') AND d.day<=?1";

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    let [source, reference, value] = args else {
        bail!("expected counterparty or original loan, bank reference and amount");
    };
    let amount = number(value)?;
    let (debit, credit, counterparty) = match kind {
        "pool-lend" => ("1160", "1000", source.to_string()),
        "pool-borrow" => ("1000", "2160", source.to_string()),
        "pool-repay" | "pool-collect" => {
            let (original, debit, credit) = if kind == "pool-repay" {
                ("pool-borrow", "2160", "1000")
            } else {
                ("pool-lend", "1000", "1160")
            };
            let loan: Option<(String,i64)> = p.db.query_row(
                &format!("SELECT counterparty,outstanding_principal_JPY FROM ({LOANS}) WHERE loan=?2 AND original_action=?3"),
                params![p.day,source,original],
                |row| Ok((row.get(0)?,row.get(1)?)),
            ).optional()?;
            let Some((party, outstanding)) = loan else {
                bail!("expected original {original} document, got {source}");
            };
            ensure!(
                amount <= outstanding,
                "return {amount} exceeds outstanding principal {outstanding} on {source}"
            );
            p.link(source)?;
            (debit, credit, party)
        }
        _ => bail!("unknown cash pool operation"),
    };
    voucher(p, "cash-pool", &counterparty, reference, p.day)?;
    p.pair(debit, credit, amount)
}
