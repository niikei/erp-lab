use crate::{
    practice::voucher,
    store::{self, Posting},
};
use anyhow::{Result, bail, ensure};
use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

const DENOMINATOR: i128 = 365 * 10_000;

pub const REGISTER: &str = "WITH paid AS (
 SELECT s.accrual,sum(s.amount) amount FROM pool_interest_settlements s JOIN documents d ON d.id=s.doc
 WHERE d.day<=?1 GROUP BY s.accrual)
 SELECT a.doc,a.loan,v.party AS counterparty,v.reference AS notice,original.reference AS loan_reference,
 CASE loan.kind WHEN 'pool-lend' THEN 'receivable' ELSE 'payable' END AS side,
 a.first_day,a.until_day,a.amount AS interest_JPY,coalesce(p.amount,0) AS settled_JPY,
 a.amount-coalesce(p.amount,0) AS outstanding_interest_JPY
 FROM pool_interest a JOIN documents d ON d.id=a.doc JOIN documents loan ON loan.id=a.loan
 JOIN vouchers original ON original.doc=loan.id JOIN vouchers v ON v.doc=d.id LEFT JOIN paid p ON p.accrual=a.doc
 WHERE d.day<=?1 ORDER BY d.seq";
pub const RATES: &str = "SELECT r.doc,r.loan,v.reference AS loan_reference,d.day AS recorded,r.effective,r.bp AS rate_bp
 FROM pool_rates r JOIN documents d ON d.id=r.doc JOIN vouchers v ON v.doc=r.loan WHERE d.day<=?1
 ORDER BY r.loan,r.effective";

#[derive(Serialize)]
pub struct Segment {
    first: String,
    until: String,
    days: i64,
    principal: i64,
    bp: u32,
    rate_doc: String,
    weighted: String,
}
#[derive(Serialize)]
pub struct Quote {
    pub loan: String,
    party: String,
    pub side: String,
    pub segments: Vec<Segment>,
    numerator: String,
    denominator: i64,
    pub amount: i64,
}
struct Loan {
    day: NaiveDate,
    party: String,
    lender: bool,
    principal: i64,
}

fn loan(db: &Connection, id: &str, as_of: &str) -> Result<Loan> {
    let (day, party, kind, principal): (String, String, String, i64) = db.query_row(
        "SELECT d.day,v.party,d.kind,abs(l.amount) FROM documents d JOIN lines l ON l.doc=d.id AND l.account IN ('1160','2160')
         JOIN vouchers v ON v.doc=d.id WHERE d.id=?1 AND d.kind IN ('pool-lend','pool-borrow') AND d.day<=?2",
        [id, as_of],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    ).optional()?
        .ok_or_else(||anyhow::anyhow!("select an original pool loan on or before the key date"))?;
    Ok(Loan {
        day: store::date(&day)?,
        party,
        lender: kind == "pool-lend",
        principal,
    })
}

// Actual/365 Fixed. Each interval uses the end-of-day principal after that
// day's returns. Rate and principal changes on the same day take effect together.
pub fn quote(db: &Connection, as_of: &str, id: &str, start: &str, end: &str) -> Result<Quote> {
    let first = store::date(start)?;
    let until = store::date(end)?;
    let as_of_date = store::date(as_of)?;
    let origin = loan(db, id, as_of)?;
    ensure!(
        origin.day <= first
            && first < until
            && until.pred_opt().is_some_and(|last| last <= as_of_date),
        "interest starts on or after the loan and must cover at least one completed day through the key date"
    );
    let mut rates = BTreeMap::new();
    let mut q=db.prepare("SELECT r.effective,r.bp,r.doc FROM pool_rates r JOIN documents d ON d.id=r.doc WHERE loan=?1 AND effective<?2 AND d.day<=?3")?;
    let mut rows = q.query([id, end, as_of])?;
    while let Some(row) = rows.next()? {
        rates.insert(
            store::date(&row.get::<_, String>(0)?)?,
            (row.get::<_, u32>(1)?, row.get::<_, String>(2)?),
        );
    }
    let mut repayments = BTreeMap::new();
    let mut q = db.prepare(
        "SELECT d.day,sum(abs(l.amount)) FROM links k JOIN documents d ON d.id=k.doc
         JOIN lines l ON l.doc=d.id AND l.account IN ('1160','2160') WHERE k.source=?1
         AND d.kind IN ('pool-repay','pool-collect') AND d.day<?2 GROUP BY d.day",
    )?;
    let mut rows = q.query([id, end])?;
    while let Some(row) = rows.next()? {
        repayments.insert(
            store::date(&row.get::<_, String>(0)?)?,
            row.get::<_, i64>(1)?,
        );
    }
    let boundaries: BTreeSet<_> = rates
        .keys()
        .chain(repayments.keys())
        .copied()
        .filter(|d| *d > first)
        .chain([first, until])
        .collect();
    let mut principal = origin.principal - repayments.range(..first).map(|(_, n)| *n).sum::<i64>();
    let mut numerator = 0_i128;
    let mut segments = Vec::new();
    for (from, to) in boundaries.iter().zip(boundaries.iter().skip(1)) {
        principal -= repayments.get(from).copied().unwrap_or(0);
        ensure!(principal >= 0, "loan repayments exceed original principal");
        let (bp, rate_doc) = rates
            .range(..=from)
            .next_back()
            .map(|(_, rate)| rate)
            .ok_or_else(|| anyhow::anyhow!("missing interest condition at {from}"))?;
        let days = (*to - *from).num_days();
        let weight = i128::from(principal) * i128::from(*bp) * i128::from(days);
        numerator += weight;
        segments.push(Segment {
            first: from.to_string(),
            until: to.to_string(),
            days,
            principal,
            bp: *bp,
            rate_doc: rate_doc.clone(),
            weighted: weight.to_string(),
        });
    }
    let amount = i64::try_from((numerator + DENOMINATOR / 2) / DENOMINATOR)?;
    ensure!(
        amount <= 1_000_000_000,
        "interest exceeds the supported JPY posting size"
    );
    Ok(Quote {
        loan: id.to_owned(),
        party: origin.party,
        side: if origin.lender {
            "receivable"
        } else {
            "payable"
        }
        .into(),
        segments,
        numerator: numerator.to_string(),
        denominator: DENOMINATOR as i64,
        amount,
    })
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("pool-rate", [id, effective, bp]) => {
            let origin = loan(p.db, id, p.day)?;
            ensure!(store::date(effective)? >= origin.day, "rate precedes loan");
            let bp = bp.parse::<u32>()?;
            let frozen: bool = p.db.query_row(
                "SELECT EXISTS(SELECT 1 FROM pool_interest WHERE loan=?1 AND until_day>?2)",
                [id, effective],
                |r| r.get(0),
            )?;
            ensure!(
                !frozen,
                "rate precedes the end of a recorded interest accrual"
            );
            p.db.execute(
                "INSERT INTO pool_rates VALUES (?1,?2,?3,?4)",
                params![p.id, id, effective, bp],
            )?;
            p.link(id)?;
        }
        ("pool-interest", [id, notice, start, end]) => {
            let q = quote(p.db, p.day, id, start, end)?;
            let overlaps: bool = p.db.query_row(
                "SELECT EXISTS(SELECT 1 FROM pool_interest WHERE loan=?1 AND first_day<?3 AND until_day>?2)",
                [id, start, end],
                |r| r.get(0),
            )?;
            ensure!(
                !overlaps,
                "another interest accrual covers part of this interval"
            );
            voucher(p, "pool-interest", &q.party, notice, p.day)?;
            p.db.execute(
                "INSERT INTO pool_interest VALUES (?1,?2,?3,?4,?5)",
                params![p.id, id, start, end, q.amount],
            )?;
            p.link(id)?;
            for rate in q
                .segments
                .iter()
                .map(|s| s.rate_doc.as_str())
                .collect::<BTreeSet<_>>()
            {
                p.link(rate)?;
            }
            if q.side == "receivable" {
                p.pair("1161", "4100", q.amount)?;
            } else {
                p.pair("5600", "2161", q.amount)?;
            }
        }
        ("pool-interest-pay" | "pool-interest-receive", [accrual, reference, value]) => {
            let amount = store::number(value)?;
            let (party, side, remaining): (String, String, i64) = p.db.query_row(
                &format!("SELECT counterparty,side,outstanding_interest_JPY FROM ({REGISTER}) WHERE doc=?2"),
                [p.day, accrual],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            ).optional()?.ok_or_else(||anyhow::anyhow!("select an interest accrual"))?;
            let receipt = kind == "pool-interest-receive";
            ensure!(
                receipt == (side == "receivable"),
                "settlement direction differs from the original interest accrual"
            );
            ensure!(
                amount <= remaining,
                "settlement exceeds outstanding interest {remaining}"
            );
            voucher(p, "cash-pool", &party, reference, p.day)?;
            p.db.execute(
                "INSERT INTO pool_interest_settlements VALUES (?1,?2,?3)",
                params![p.id, accrual, amount],
            )?;
            p.link(accrual)?;
            if receipt {
                p.pair("1000", "1161", amount)?;
            } else {
                p.pair("2161", "1000", amount)?;
            }
        }
        _ => bail!("invalid pool interest operation; run erp help"),
    }
    Ok(())
}
