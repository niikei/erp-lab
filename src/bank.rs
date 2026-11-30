use crate::store::{Posting, number};
use anyhow::{Result, bail, ensure};
use rusqlite::{OptionalExtension, params};

// Bank-statement matching is independent of customer/supplier open-item clearing.
const ACTIVE: &str = "SELECT m.doc,m.statement FROM bank_matches m JOIN documents d ON d.id=m.doc
 WHERE d.day<=?1 AND NOT EXISTS (SELECT 1 FROM bank_resets z JOIN documents zd ON zd.id=z.doc
  WHERE z.match_id=m.doc AND zd.day<=?1)";

pub fn unmatched() -> String {
    format!("WITH active AS ({ACTIVE}), flows AS (
       SELECT l.doc,sum(l.amount) AS amount FROM lines l JOIN documents d ON d.id=l.doc
       WHERE d.day<=?1 AND l.account='1000' GROUP BY l.doc HAVING sum(l.amount)<>0)
       SELECT 'bank' AS side,s.doc,s.bank_ref AS reference,s.amount AS signed_JPY FROM bank_lines s
       JOIN documents d ON d.id=s.doc WHERE d.day<=?1 AND NOT EXISTS (SELECT 1 FROM active a WHERE a.statement=s.doc)
       UNION ALL SELECT 'book',f.doc,'',f.amount FROM flows f WHERE NOT EXISTS (
       SELECT 1 FROM bank_match_entries e JOIN active a ON a.doc=e.match_id WHERE e.book_doc=f.doc)
       ORDER BY side,doc")
}

fn reconcile(p: &Posting<'_>, statement: &str, entries: &[&str]) -> Result<()> {
    ensure!(!entries.is_empty(), "specify at least one book entry");
    let bank: Option<i64> =
        p.db.query_row(
            &format!(
                "SELECT b.amount FROM bank_lines b WHERE b.doc=?2
       AND NOT EXISTS(SELECT 1 FROM ({ACTIVE}) a WHERE a.statement=b.doc)"
            ),
            params![p.day, statement],
            |r| r.get(0),
        )
        .optional()?;
    let amount = bank.ok_or_else(|| anyhow::anyhow!("unknown or matched statement {statement}"))?;
    p.db.execute(
        "INSERT INTO bank_matches VALUES (?1,?2)",
        params![p.id, statement],
    )?;
    p.link(statement)?;
    let mut total = 0_i128;
    for id in entries {
        let query=format!("SELECT sum(l.amount) FROM lines l WHERE l.account='1000' AND l.doc=?2
          AND NOT EXISTS (SELECT 1 FROM bank_match_entries e JOIN ({ACTIVE}) a ON a.doc=e.match_id WHERE e.book_doc=?2)");
        let value: Option<i64> = p.db.query_row(&query, params![p.day, id], |r| r.get(0))?;
        let value = value
            .filter(|v| *v != 0)
            .ok_or_else(|| anyhow::anyhow!("no unmatched bank posting on {id}"))?;
        total += i128::from(value);
        p.db.execute(
            "INSERT INTO bank_match_entries VALUES (?1,?2)",
            params![p.id, id],
        )?;
        p.link(id)?;
    }
    ensure!(
        total == i128::from(amount),
        "bank line is {amount}, selected book total is {total}"
    );
    Ok(())
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("bank-line", [reference, side, value]) => {
            let amount = number(value)?;
            let signed = match *side {
                "IN" => amount,
                "OUT" => -amount,
                _ => bail!("expected IN or OUT"),
            };
            p.db.execute(
                "INSERT INTO bank_lines VALUES (?1,?2,?3)",
                params![p.id, reference, signed],
            )?;
            Ok(())
        }
        ("reconcile", [statement, entries @ ..]) => reconcile(p, statement, entries),
        ("unmatch", [matched]) => {
            p.db.execute(
                "INSERT INTO bank_resets VALUES (?1,?2)",
                params![p.id, matched],
            )?;
            p.link(matched)
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
