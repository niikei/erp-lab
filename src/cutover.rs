use crate::{finance::OPEN, store::date};
use anyhow::Result;
use rusqlite::Connection;
use serde::Serialize;

#[derive(Serialize)]
struct Balance {
    account: String,
    signed_jpy: i64,
}

#[derive(Serialize)]
struct Item {
    document: String,
    account: String,
    party: String,
    signed_jpy: i64,
    document_date: Option<String>,
    reference: Option<String>,
    due: Option<String>,
}

#[derive(Serialize)]
struct Extract<'a> {
    company: &'a str,
    ledger: &'a str,
    currency: &'a str,
    key_date: &'a str,
    balances: Vec<Balance>,
    items: Vec<Item>,
}

pub fn extract(db: &mut Connection, day: &str) -> Result<String> {
    date(day)?;
    // Both reports must refer to the same committed state, even on a live workbench.
    let tx = db.transaction()?;
    let balances = tx
        .prepare(
            "SELECT a.code,coalesce(sum(l.amount),0) FROM accounts a
         LEFT JOIN (lines l JOIN documents d ON d.id=l.doc AND d.day<=?1) ON a.code=l.account
         GROUP BY a.code ORDER BY a.code",
        )?
        .query_map([day], |r| {
            Ok(Balance {
                account: r.get(0)?,
                signed_jpy: r.get(1)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let items = tx
        .prepare(&format!(
            "SELECT o.doc,o.account,o.party,o.amount,v.doc_date,v.reference,m.due
        FROM ({OPEN}) o LEFT JOIN vouchers v ON v.doc=o.doc LEFT JOIN maturities m ON m.doc=o.doc
        ORDER BY o.doc"
        ))?
        .query_map([day], |r| {
            Ok(Item {
                document: r.get(0)?,
                account: r.get(1)?,
                party: r.get(2)?,
                signed_jpy: r.get(3)?,
                document_date: r.get(4)?,
                reference: r.get(5)?,
                due: r.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let company = crate::store::company(&tx)?;
    tx.commit()?;
    Ok(serde_json::to_string_pretty(&Extract {
        company: &company,
        ledger: "0L",
        currency: "JPY",
        key_date: day,
        balances,
        items,
    })?)
}
