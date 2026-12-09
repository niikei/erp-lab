use crate::store;
use anyhow::{Result, ensure};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

/// End-of-day statement evidence available on the inquiry date, read in the caller's snapshot.
pub fn at(db: &Connection, as_of: &str, through: &str) -> Result<Value> {
    ensure!(
        store::date(through)? <= store::date(as_of)?,
        "statement date exceeds inquiry date"
    );
    let company = store::company(db)?;
    let account = format!("{company}-JPY");
    let history = {
        let mut stmt = db.prepare(
            "SELECT DISTINCT s.closing_day FROM bank_statements s JOIN documents d ON d.id=s.doc
             WHERE s.account_id=?1 AND d.day<=?2 ORDER BY s.closing_day DESC",
        )?;
        stmt.query_map(params![account, as_of], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let header = db
        .query_row(
            "SELECT s.doc,s.sequence,s.statement_id,s.closing_day,s.closing,a.amount,d.day
         FROM bank_statements s JOIN documents d ON d.id=s.doc
         LEFT JOIN bank_available_balances a ON a.statement=s.doc
         WHERE s.account_id=?1 AND d.day<=?2 AND s.closing_day<=?3
         ORDER BY s.closing_day DESC,s.sequence DESC LIMIT 1",
            params![account, as_of, through],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, i64>(4)?,
                    r.get::<_, Option<i64>>(5)?,
                    r.get::<_, String>(6)?,
                ))
            },
        )
        .optional()?;
    let mut result = json!({"company":company,"account":account,"as_of":as_of,"through":through,"history":history,"balance":null});
    if let Some((doc, sequence, id, close, booked, reported, imported)) = header {
        // A future-valued item in a previous statement can still affect this close.
        let mut stmt = db.prepare(
            "SELECT s.statement_id,r.doc,b.bank_ref,r.booking_day,r.value_day,b.amount
             FROM bank_statements s JOIN documents d ON d.id=s.doc JOIN bank_statement_rows r ON r.statement=s.doc
             JOIN bank_lines b ON b.doc=r.doc WHERE s.account_id=?1 AND s.sequence<=?2 AND d.day<=?3
             AND (r.value_day IS NULL OR r.value_day>?4) ORDER BY s.sequence,r.ordinal"
        )?;
        let mut rows = stmt.query(params![account, sequence, as_of, close])?;
        let mut adjustments = Vec::new();
        let mut missing_dates = 0u64;
        let mut future_bookings = 0i128;
        while let Some(r) = rows.next()? {
            let Some(value_day) = r.get::<_, Option<String>>(4)? else {
                missing_dates += 1;
                continue;
            };
            let signed = r.get::<_, i64>(5)?;
            future_bookings += i128::from(signed);
            adjustments.push(
                json!({"statement":r.get::<_,String>(0)?, "item":r.get::<_,String>(1)?,
                "reference":r.get::<_,String>(2)?, "booking_day":r.get::<_,String>(3)?,
                "value_day":value_day, "signed":signed.to_string()}),
            );
        }
        let valued = i128::from(booked) - future_bookings;
        result["balance"] = json!({"document":doc,"statement":id,"sequence":sequence,"closing_day":close,"imported":imported,
            "booked":booked.to_string(),"value_dated":valued.to_string(),"reported_available":reported.map(|n| n.to_string()),
            "available":reported.map(i128::from).unwrap_or(valued).to_string(),
            "future_bookings":future_bookings.to_string(),"missing_value_dates":missing_dates,"adjustments":adjustments});
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bank_file;
    const FIRST: &str = include_str!("../cases/treasury/bank-balances/103.xml");
    const SECOND: &str = include_str!("../cases/treasury/bank-balances/104.xml");
    const THIRD: &str = include_str!("../cases/treasury/bank-balances/105.xml");

    #[test]
    fn separate_bank_notification_from_fallback_and_retain_prior_value_dates() -> Result<()> {
        let mut db = store::configure(Connection::open_in_memory()?, true)?;
        let mut events = Vec::new();
        for (date, xml) in [
            ("2026-11-01", FIRST),
            ("2026-11-02", SECOND),
            ("2026-11-04", THIRD),
        ] {
            events.push(bank_file::import(&mut db, date, xml, true)?.event);
        }
        assert_eq!(
            bank_file::import(&mut db, "2026-11-05", SECOND, true)?.status,
            "already imported"
        );
        assert!(at(&db, "2026-10-31", "2026-10-31")?["balance"].is_null());
        let first = at(&db, "2026-11-01", "2026-11-01")?;
        assert_eq!(first["balance"]["booked"], "20000");
        assert_eq!(first["balance"]["closing_day"], "2026-10-31");
        assert_eq!(first["balance"]["value_dated"], "100000");
        assert!(first["balance"]["reported_available"].is_null());
        assert_eq!(first["balance"]["available"], "100000");
        let second = at(&db, "2026-11-04", "2026-11-01")?;
        assert_eq!(second["balance"]["future_bookings"], "-65000");
        assert_eq!(second["balance"]["value_dated"], "100000");
        assert_eq!(second["balance"]["reported_available"], "0");
        assert_eq!(
            second["balance"]["adjustments"].as_array().unwrap().len(),
            2
        );
        let last = at(&db, "2026-11-04", "2026-11-03")?;
        assert_eq!(last["balance"]["value_dated"], "35000");
        assert_eq!(last["balance"]["available"], "35000");
        assert_eq!(last["balance"]["adjustments"], json!([]));
        let mut copy = store::configure(Connection::open_in_memory()?, true)?;
        store::replay(&mut copy, &events.join("\n"), "statement replay")?;
        assert_eq!(second, at(&copy, "2026-11-04", "2026-11-01")?);
        Ok(())
    }

    #[test]
    fn preserve_transaction_ids_and_reject_changed_reported_balance() -> Result<()> {
        let mut db = store::configure(Connection::open_in_memory()?, true)?;
        let xml = SECOND.replace("</Ntry>","<NtryDtls><TxDtls><Refs><EndToEndId>RX-TEST</EndToEndId></Refs></TxDtls></NtryDtls></Ntry>");
        let original = bank_file::import(&mut db, "2026-11-02", &xml, false)?;
        assert!(original.event.contains("CLAV V1 0 TXREFS V1"));
        assert!(at(&db, "2026-11-02", "2026-11-01")?["balance"].is_null());
        bank_file::import(&mut db, "2026-11-02", &xml, true)?;
        assert!(bank_file::register(&db, "2026-11-02")?.contains("RX-TEST"));
        let changed = xml.replace(">0</Amt>", ">1</Amt>");
        assert!(bank_file::import(&mut db, "2026-11-03", &changed, true).is_err());
        assert_eq!(
            at(&db, "2026-11-03", "2026-11-01")?["balance"]["reported_available"],
            "0"
        );
        Ok(())
    }
}
