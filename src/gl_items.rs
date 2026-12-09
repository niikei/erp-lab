use crate::{
    ledger::Ledger,
    report,
    store::{self, Posting},
};
use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, params};

const STATUS: &str = include_str!("gl_item_status.sql");
const GROUPS: &str = "SELECT po,count(*) AS item_count,sum(debit_JPY) AS debit_JPY,
 sum(journal_credit_JPY) AS journal_credit_JPY,sum(debit_minus_credit) AS signed_JPY,
 CASE WHEN sum(debit_minus_credit)=0 THEN 'Ready' ELSE 'Difference' END AS status
 FROM item_status WHERE account='2100' AND status='Open' AND po IS NOT NULL GROUP BY po ORDER BY po";

pub fn items(
    db: &Connection,
    day: &str,
    ledger: Ledger,
    code: Option<&str>,
    status: &str,
    from: Option<&str>,
    po: Option<&str>,
) -> Result<String> {
    store::date(day)?;
    if let Some(first) = from {
        store::date(first)?;
        ensure!(first <= day, "posting date range ends before it starts");
    }
    ensure!(
        matches!(status, "ALL" | "OPEN" | "CLEARED"),
        "select ALL, OPEN or CLEARED"
    );
    ensure!(
        status == "ALL" || code == Some("2100"),
        "open-item selection is available for GR/IR account 2100"
    );
    if let Some(code) = code {
        report::require_account(db, code)?;
    }
    let book = if ledger == Ledger::Base { "0L" } else { "MG" };
    let sql = format!(
        "{STATUS}
        SELECT day,doc,kind,ordinal,account,storage_ledger,debit_JPY,journal_credit_JPY,
               debit_minus_credit,po,status,clearing,clearing_date,reset,reset_date
        FROM item_status
        WHERE (?3 IS NULL OR account=?3) AND (?4='ALL' OR upper(status)=?4)
          AND (?5 IS NULL OR day>=?5) AND (?6 IS NULL OR po=?6)
        ORDER BY seq,ordinal"
    );
    report::table(db, &sql, params![day, book, code, status, from, po])
}

pub fn proposals(db: &Connection, day: &str) -> Result<String> {
    store::date(day)?;
    report::table(db, &format!("{STATUS} {GROUPS}"), [day, "0L"])
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("gl-clear", [po]) => {
            let select = format!(
                "{STATUS} SELECT doc,ordinal,debit_minus_credit FROM item_status
                WHERE account='2100' AND po=?3 AND status='Open' ORDER BY seq,ordinal"
            );
            let mut stmt = p.db.prepare(&select)?;
            let rows: Vec<(String, i64, i64)> = stmt
                .query_map([p.day, "0L", po], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<rusqlite::Result<_>>()?;
            ensure!(!rows.is_empty(), "no open GR/IR lines for {po}");
            ensure!(
                rows.iter().map(|(_, _, v)| i128::from(*v)).sum::<i128>() == 0,
                "GR/IR group {po} has a nonzero balance"
            );
            p.db.execute("INSERT INTO gl_clearings VALUES (?1,?2)", [&p.id, po])?;
            for (item, ordinal, _) in rows {
                p.db.execute(
                    "INSERT INTO gl_cleared_lines VALUES (?1,?2,?3)",
                    params![p.id, item, ordinal],
                )?;
            }
            p.db.execute(
                "INSERT INTO links SELECT DISTINCT ?1,item FROM gl_cleared_lines WHERE clearing=?1",
                [p.id],
            )?;
            Ok(())
        }
        ("gl-reset", [clearing, reason]) => {
            let sql = "INSERT INTO gl_clearing_resets SELECT ?1,c.doc,?3 FROM gl_clearings c
                WHERE c.doc=?2 AND NOT EXISTS (SELECT 1 FROM gl_clearing_resets r WHERE r.clearing=c.doc)";
            let count = p.db.execute(sql, params![p.id, clearing, reason])?;
            ensure!(count == 1, "select an active GR/IR clearing document");
            p.link(clearing)
        }
        _ => bail!("wrong G/L clearing arguments; run erp help"),
    }
}
