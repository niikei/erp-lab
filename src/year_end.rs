use crate::store::{Posting, date, number};
use anyhow::{Result, bail, ensure};
use chrono::Datelike;
use rusqlite::{Connection, params};
use std::fmt::Write;

pub const REGISTER:&str="SELECT a.doc,a.party,a.service_ref,a.amount AS estimate_JPY,a.planned_reversal,
 r.doc AS reversal,m.invoice,CASE WHEN m.invoice IS NOT NULL THEN (SELECT sum(l.amount) FROM lines l WHERE l.doc=m.invoice AND l.account='5100') END AS invoice_net_JPY,
 CASE WHEN r.doc IS NULL THEN a.amount ELSE 0 END AS carrying_JPY
 FROM expense_accruals a JOIN documents d ON d.id=a.doc
 LEFT JOIN (accrual_reversals r JOIN documents rd ON rd.id=r.doc AND rd.day<=?1) ON r.accrual=a.doc
 LEFT JOIN (accrual_matches m JOIN documents md ON md.id=m.doc AND md.day<=?1) ON m.accrual=a.doc
 WHERE d.day<=?1 ORDER BY d.seq";

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("accrue", [party, reference, amount, planned]) => {
            ensure!(
                date(planned)? > date(p.day)?,
                "planned reversal must follow the accrual posting"
            );
            let amount = number(amount)?;
            p.db.execute(
                "INSERT INTO expense_accruals VALUES (?1,?2,?3,?4,?5)",
                params![p.id, party, reference, amount, planned],
            )?;
            p.pair("5100", "2300", amount)
        }
        ("reverse-accrual", items) if !items.is_empty() => {
            for id in items {
                let (planned, amount): (String, i64) = p.db.query_row(
                    "SELECT planned_reversal,amount FROM expense_accruals WHERE doc=?1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?;
                ensure!(
                    planned.as_str() <= p.day,
                    "planned reversal of {id} is on {planned}"
                );
                p.db.execute(
                    "INSERT INTO accrual_reversals VALUES (?1,?2)",
                    params![id, p.id],
                )?;
                p.link(id)?;
                p.pair("2300", "5100", amount)?;
            }
            Ok(())
        }
        ("match-accrual", [accrual, invoice]) => {
            let matches:bool=p.db.query_row("SELECT EXISTS(SELECT 1 FROM expense_accruals a
                JOIN vouchers v ON v.party=a.party AND v.series='AP' JOIN documents i ON i.id=v.doc JOIN documents e ON e.id=a.doc
                WHERE a.doc=?1 AND v.doc=?2 AND i.seq>e.seq)",[accrual,invoice],|r|r.get(0))?;
            ensure!(
                matches,
                "expected a later operating supplier invoice from the accrual counterparty"
            );
            p.db.execute(
                "INSERT INTO accrual_matches VALUES (?1,?2,?3)",
                params![accrual, invoice, p.id],
            )?;
            p.link(accrual)?;
            p.link(invoice)
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}

pub struct FiscalBalance {
    pub code: String,
    pub name: String,
    pub class: String,
    pub prior: i128,
    pub debit: i128,
    pub credit: i128,
}

impl FiscalBalance {
    pub fn nominal(&self) -> bool {
        matches!(self.class.as_str(), "revenue" | "expense")
    }

    pub fn opening(&self) -> i128 {
        if self.nominal() { 0 } else { self.prior }
    }

    pub fn closing(&self) -> i128 {
        self.opening() + self.debit - self.credit
    }
}

pub fn fiscal_balances(
    db: &Connection,
    day: &str,
    ledger: crate::ledger::Ledger,
) -> Result<Vec<FiscalBalance>> {
    let start = format!("{}-01-01", &day[..4]);
    let mut stmt = db.prepare(&format!(
        "SELECT a.code,a.name,a.class,
        coalesce(sum(CASE WHEN l.day<?1 THEN l.amount ELSE 0 END),0),
        coalesce(sum(CASE WHEN l.day>=?1 THEN l.debit_figure ELSE 0 END),0),
        coalesce(sum(CASE WHEN l.day>=?1 THEN l.credit_figure ELSE 0 END),0)
        FROM accounts a LEFT JOIN {} l ON l.account=a.code AND l.day<=?2
        GROUP BY a.code ORDER BY a.code",
        ledger.figures()
    ))?;
    let rows = stmt.query_map([&start, day], |r| {
        Ok(FiscalBalance {
            code: r.get(0)?,
            name: r.get(1)?,
            class: r.get(2)?,
            prior: i128::from(r.get::<_, i64>(3)?),
            debit: i128::from(r.get::<_, i64>(4)?),
            credit: i128::from(r.get::<_, i64>(5)?),
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Calendar periods through the key date. The fiscal opening is the same
/// balance used in the annual statement, including a zero opening for P&L.
pub fn account_periods(
    db: &Connection,
    day: &str,
    code: &str,
    ledger: crate::ledger::Ledger,
) -> Result<String> {
    let at = date(day)?;
    let balance = fiscal_balances(db, day, ledger)?
        .into_iter()
        .find(|row| row.code == code)
        .ok_or_else(|| anyhow::anyhow!("unknown account: {code}"))?;
    let start = format!("{}-01-01", &day[..4]);
    let mut stmt = db.prepare(&format!(
        "SELECT cast(substr(day,6,2) AS INTEGER), sum(debit_figure), sum(credit_figure)
         FROM {} WHERE account=?1 AND day BETWEEN ?2 AND ?3 GROUP BY 1",
        ledger.figures()
    ))?;
    let activity = stmt
        .query_map([code, &start, day], |r| {
            Ok((
                r.get::<_, u32>(0)?,
                (r.get::<_, i64>(1)?, r.get::<_, i64>(2)?),
            ))
        })?
        .collect::<rusqlite::Result<std::collections::BTreeMap<_, _>>>()?;
    let mut output = String::from(
        "code\taccount\tperiod\topening_signed_JPY\tdebit_turnover\tcredit_turnover\tclosing_signed_JPY\n",
    );
    let mut opening = balance.opening();
    for month in 1..=at.month() {
        let (debit, credit) = activity.get(&month).copied().unwrap_or_default();
        let closing = opening + i128::from(debit) - i128::from(credit);
        writeln!(
            output,
            "{code}\t{}\t{}-{month:02}\t{opening}\t{debit}\t{credit}\t{closing}",
            balance.name,
            &day[..4]
        )?;
        opening = closing;
    }
    Ok(output)
}

pub fn fiscal(
    db: &Connection,
    day: &str,
    mapping: bool,
    ledger: crate::ledger::Ledger,
) -> Result<String> {
    let mut text = if mapping {
        String::from("source_code\taccount\tdestination\topening_signed_JPY\n")
    } else {
        String::from(
            "code\taccount\topening_signed_JPY\tdebit_turnover\tcredit_turnover\tclosing_signed_JPY\n",
        )
    };
    let mut retained = 0_i128;
    let mut totals = [0_i128; 4];
    for balance in fiscal_balances(db, day, ledger)? {
        let (code, name) = (&balance.code, &balance.name);
        let (prior, debit, credit) = (balance.prior, balance.debit, balance.credit);
        let nominal = balance.nominal();
        if mapping {
            if prior != 0 {
                writeln!(
                    text,
                    "{code}\t{name}\t{}\t{prior}",
                    if nominal { "RE-BF" } else { code }
                )?;
            }
        } else {
            if nominal {
                retained += prior;
            }
            let opening = balance.opening();
            let closing = balance.closing();
            writeln!(
                text,
                "{code}\t{name}\t{opening}\t{debit}\t{credit}\t{closing}"
            )?;
            for (total, amount) in totals.iter_mut().zip([opening, debit, credit, closing]) {
                *total += amount;
            }
        }
    }
    if !mapping {
        writeln!(
            text,
            "RE-BF\tRetained earnings brought forward\t{retained}\t0\t0\t{retained}"
        )?;
        writeln!(
            text,
            "TOTAL\t\t{}\t{}\t{}\t{}",
            totals[0] + retained,
            totals[1],
            totals[2],
            totals[3] + retained
        )?;
    }
    Ok(text)
}
