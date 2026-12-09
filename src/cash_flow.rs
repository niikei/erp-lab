//! End-of-day JPY cash flows for one legal entity. Forecast offsets are applied
//! to a party's due-date bucket, never recorded against an individual invoice.
use crate::{finance::OPEN, store};
use anyhow::{Result, ensure};
use rusqlite::Connection;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug)]
struct Item {
    level: String,
    doc: String,
    posted: String,
    party: String,
    account: String,
    reference: String,
    due: Option<String>,
    amount: i64,
    source: String,
}

#[derive(Default)]
struct Day {
    receipts: i128,
    payments: i128,
    transit: i128,
    gross_payments: i128,
    requests: i128,
}

#[derive(Deserialize)]
pub struct PaymentRequest {
    pub id: String,
    pub reference: String,
    pub due: String,
    pub released: String,
    pub payer: String,
    pub receiver: String,
    pub amount: String,
}
pub fn analyze(
    db: &Connection,
    as_of: &str,
    until: &str,
    reserve: i64,
    requests: &[PaymentRequest],
) -> Result<Value> {
    store::date(as_of)?;
    store::date(until)?;
    ensure!(as_of <= until, "forecast end precedes the key date");
    ensure!(reserve >= 0, "reserve must be nonnegative");

    // Keep the original currency amounts exact across the JSON / JavaScript boundary.
    let query = format!(
        "WITH open_items AS ({OPEN}), flows(level,doc,posted,party,account,reference,due,amount,source) AS (
         SELECT 'ACTUAL',l.doc,d.day,'','1000',coalesce(v.reference,''),d.day,l.amount,d.kind
         FROM lines l JOIN documents d ON d.id=l.doc LEFT JOIN vouchers v ON v.doc=l.doc
         WHERE l.account='1000' AND d.day<=?1
         UNION ALL
         SELECT CASE WHEN o.account='1100' THEN 'REC_N' ELSE 'PAY_N' END,
            o.doc,d.day,o.party,o.account,coalesce(v.reference,''),m.due,o.amount,d.kind
         FROM open_items o JOIN documents d ON d.id=o.doc
         LEFT JOIN maturities m ON m.doc=o.doc LEFT JOIN vouchers v ON v.doc=o.doc
         UNION ALL
         SELECT 'SI_CIT',t.doc,t.run_day,t.receiver,'2185',t.request_id,t.due_day,l.amount,'F111'
         FROM transfer_payments t JOIN lines l ON l.doc=t.doc AND l.account='2185'
         WHERE t.run_day<=?1 AND NOT EXISTS (
            SELECT 1 FROM transfer_debits b JOIN documents d ON d.id=b.doc
            WHERE b.payment=t.doc AND d.day<=?1))
         SELECT * FROM flows ORDER BY posted,doc,account,amount"
    );
    let mut stmt = db.prepare(&query)?;
    let items = stmt.query_map([as_of], |r| {
        Ok(Item {
            level: r.get(0)?,
            doc: r.get(1)?,
            posted: r.get(2)?,
            party: r.get(3)?,
            account: r.get(4)?,
            reference: r.get(5)?,
            due: r.get(6)?,
            amount: r.get(7)?,
            source: r.get(8)?,
        })
    })?;
    let mut actual = 0i128;
    let mut offsets = BTreeMap::<(String, String), i128>::new();
    let mut dues = BTreeMap::<(String, String, String), i128>::new();
    let mut days = BTreeMap::<String, Day>::new();
    days.entry(as_of.to_owned()).or_default();
    let mut sources = Vec::new();
    for item in items {
        let i = item?;
        let amount = i128::from(i.amount);
        let mut effective = None;
        let timing = match i.level.as_str() {
            "ACTUAL" => {
                actual += amount;
                "booked"
            }
            "SI_CIT" => {
                // The F111 run is already due. Reserve the expected bank debit today.
                days.entry(as_of.to_owned()).or_default().transit += amount;
                effective = Some(as_of);
                "in_transit"
            }
            _ if (i.account == "1100" && amount < 0) || (i.account == "2000" && amount > 0) => {
                *offsets
                    .entry((i.account.clone(), i.party.clone()))
                    .or_default() += amount.abs();
                "offset"
            }
            _ => {
                effective = match i.due.as_deref() {
                    Some(d) => Some(d.max(as_of)),
                    None if i.account == "2000" => Some(as_of),
                    None => None,
                };
                if let Some(d) = effective.filter(|d| *d <= until) {
                    *dues
                        .entry((d.to_owned(), i.account.clone(), i.party.clone()))
                        .or_default() += amount;
                }
                if i.due.is_some() { "dated" } else { "undated" }
            }
        };
        sources.push(
            json!({"doc":i.doc,"level":i.level,"posted":i.posted,"party":i.party,
            "account":i.account,"reference":i.reference,"due":i.due,"effective":effective,
            "amount":amount.to_string(),"timing":timing,"source":i.source}),
        );
    }
    let company = store::company(db)?;
    let mut ids = BTreeSet::new();
    let mut already_paid = db.prepare(
        "SELECT EXISTS(SELECT 1 FROM transfer_payments WHERE request_id=?1 AND run_day<=?2)",
    )?;
    for request in requests.iter().filter(|r| r.payer == company) {
        store::date(&request.released)?;
        store::date(&request.due)?;
        ensure!(
            ids.insert(&request.id),
            "duplicate payment request {}",
            request.id
        );
        let amount: i64 = request.amount.parse()?;
        ensure!(
            amount > 0 && !request.id.is_empty() && request.receiver != company,
            "invalid payment request"
        );
        if request.released.as_str() > as_of
            || already_paid.query_row([&request.id, as_of], |r| r.get::<_, bool>(0))?
        {
            continue;
        }
        let effective = request.due.as_str().max(as_of);
        if effective <= until {
            days.entry(effective.to_owned()).or_default().requests -= i128::from(amount);
        }
        sources.push(json!({"doc":request.id,"level":"LAB_REQ","posted":request.released,"party":request.receiver,
           "account":"","reference":request.reference,"due":request.due,"effective":effective,"amount":(-i128::from(amount)).to_string(),
           "timing":"released","source":"F0691"}));
    }
    let mut buckets = Vec::new();
    for ((date, account, party), gross) in dues {
        let available = offsets.entry((account.clone(), party.clone())).or_default();
        let used = gross.abs().min(*available);
        *available -= used;
        let expected = gross - gross.signum() * used;
        let day = days.entry(date.clone()).or_default();
        if account == "1100" {
            day.receipts += expected;
        } else {
            day.payments += expected;
            day.gross_payments += gross;
        }
        buckets.push(
            json!({"date":date,"account":account,"party":party,"gross":gross.to_string(),
            "offset":used.to_string(),"expected":expected.to_string()}),
        );
    }
    let mut timeline = Vec::new();
    let mut planned = actual;
    let mut prudent = actual;
    // The minimum is taken over projected daily closes, including the as-of day.
    let mut lowest = i128::MAX;
    let mut low_date = as_of.to_owned();
    for (date, day) in days {
        planned += day.receipts + day.payments + day.transit + day.requests;
        prudent += day.gross_payments + day.transit + day.requests;
        if planned < lowest {
            lowest = planned;
            low_date = date.clone();
        }
        timeline.push(json!({"date":date,"receipts":day.receipts.to_string(),"payments":day.payments.to_string(),
            "grossPayments":day.gross_payments.to_string(),"transit":day.transit.to_string(),"requests":day.requests.to_string(),
            "planned":planned.to_string(),"prudent":prudent.to_string()}));
    }
    let excess = prudent - i128::from(reserve);
    Ok(
        json!({"company":company,"asOf":as_of,"until":until,"reserve":reserve.to_string(),
        "actual":actual.to_string(),"planned":planned.to_string(),"lowest":lowest.to_string(),"lowDate":low_date,
        "prudent":prudent.to_string(),"ceiling":excess.max(0).to_string(),"shortfall":(-excess).max(0).to_string(),
        "items":sources,"buckets":buckets,"timeline":timeline}),
    )
}
