use crate::store::{Posting, number};
use anyhow::{Result, bail, ensure};
use rusqlite::{OptionalExtension, params};

// Bank-statement matching is independent of customer/supplier open-item clearing.
const ACTIVE: &str = "SELECT m.doc,m.statement FROM bank_matches m JOIN documents d ON d.id=m.doc
 WHERE d.day<=?1 AND NOT EXISTS (SELECT 1 FROM bank_resets z JOIN documents zd ON zd.id=z.doc
  WHERE z.match_id=m.doc AND zd.day<=?1)";

// One row per statement line or book movement, even when a single statement
// is matched to several vouchers. Later resets leave earlier key dates intact.
pub fn evidence() -> String {
    format!("WITH active AS ({ACTIVE}), matched_books AS (
       SELECT e.book_doc,a.doc FROM active a JOIN bank_match_entries e ON e.match_id=a.doc
     ), movements AS (
       SELECT l.doc,sum(l.amount) AS amount FROM lines l JOIN documents d ON d.id=l.doc
       WHERE l.account='1000' AND d.day<=?1 GROUP BY l.doc HAVING sum(l.amount)<>0)
     SELECT d.day AS posting_date,'bank' AS side,b.doc,b.bank_ref AS reference,b.amount AS signed_JPY,
       coalesce(a.doc,'') AS match_id FROM bank_lines b JOIN documents d ON d.id=b.doc
       LEFT JOIN active a ON a.statement=b.doc WHERE d.day<=?1
     UNION ALL SELECT d.day,'book',m.doc,coalesce(v.reference,''),m.amount,coalesce(a.doc,'')
       FROM movements m JOIN documents d ON d.id=m.doc LEFT JOIN vouchers v ON v.doc=m.doc
       LEFT JOIN matched_books a ON a.book_doc=m.doc")
}

pub fn monitor() -> String {
    include_str!("bank_monitor.sql").replace("{active}", ACTIVE)
}

pub fn unmatched() -> String {
    format!(
        "SELECT side,doc,CASE side WHEN 'bank' THEN reference ELSE '' END AS reference,signed_JPY
       FROM ({}) WHERE match_id='' ORDER BY side,doc",
        evidence()
    )
}

fn reconcile(p: &Posting<'_>, statement: &str, entries: &[&str]) -> Result<()> {
    ensure!(!entries.is_empty(), "specify at least one book entry");
    let reserved: Option<String> =
        p.db.query_row(
            "SELECT doc FROM transfer_debits WHERE statement_item=?1",
            [statement],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(doc) = reserved {
        ensure!(
            entries == [doc.as_str()],
            "照合にはこの銀行明細から記帳した振替伝票を選んでください。"
        );
    } else {
        ensure!(
            crate::cash_position::confirmed_payment(p.db, p.day, statement)?.is_none(),
            "資金照合済みの明細です。確認した支払の銀行引落を記帳してから銀行照合してください。"
        );
    }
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
        let source: Option<String> =
            p.db.query_row(
                "SELECT statement_item FROM transfer_debits WHERE doc=?1",
                [id],
                |r| r.get(0),
            )
            .optional()?;
        ensure!(
            source.as_deref().is_none_or(|s| s == statement),
            "記帳元と異なる銀行明細です。"
        );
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
