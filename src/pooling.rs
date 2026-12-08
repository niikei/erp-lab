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
            let priced: bool = p.db.query_row(
                "SELECT EXISTS(SELECT 1 FROM pool_interest WHERE loan=?1 AND until_day>?2)",
                [source, p.day],
                |r| r.get(0),
            )?;
            ensure!(
                !priced,
                "this value day has already been included in recorded interest"
            );
            p.link(source)?;
            (debit, credit, party)
        }
        _ => bail!("unknown cash pool operation"),
    };
    voucher(p, "cash-pool", &counterparty, reference, p.day)?;
    p.pair(debit, credit, amount)
}

/// A read-only, single-currency proposal. The training contract permits one
/// transfer without an overdraft. Positive signed amounts leave the subaccount.
pub fn concentration(
    plant: &rusqlite::Connection,
    header: &rusqlite::Connection,
    day: &str,
    direction: &str,
    target: &str,
    minimum: &str,
    maximum: &str,
) -> Result<serde_json::Value> {
    crate::store::date(day)?;
    let plant_code = crate::store::company(plant)?;
    let header_code = crate::store::company(header)?;
    ensure!(
        plant_code != header_code,
        "親会社と子会社の異なる帳簿を選んでください。"
    );
    ensure!(
        matches!(direction, "both" | "up" | "down"),
        "振替方向は both / up / down から選んでください。"
    );
    let yen = |value: &str| -> Result<i128> {
        ensure!(
            !value.is_empty() && value.bytes().all(|c| c.is_ascii_digit()),
            "目標・下限・上限は0以上の整数円で指定してください。"
        );
        Ok(i128::from(value.parse::<i64>().map_err(|_| {
            anyhow::anyhow!("円額が入力範囲を超えています。")
        })?))
    };
    let (target, minimum, maximum) = (yen(target)?, yen(minimum)?, yen(maximum)?);
    ensure!(
        maximum == 0 || minimum <= maximum,
        "一回の振替上限は下限以上にしてください。"
    );
    let balance = |db: &rusqlite::Connection| -> Result<i128> {
        let amount: i64 = db.query_row(
            "SELECT coalesce(sum(l.amount),0) FROM lines l
            JOIN documents d ON d.id=l.doc WHERE l.account='1000' AND d.day<=?1",
            [day],
            |r| r.get(0),
        )?;
        Ok(i128::from(amount))
    };
    let (plant_cash, header_cash) = (balance(plant)?, balance(header)?);
    let gap = plant_cash - target;
    let available = if gap > 0 { plant_cash } else { header_cash }.max(0);
    let capped = if maximum == 0 {
        gap.abs()
    } else {
        gap.abs().min(maximum)
    };
    let feasible = capped.min(available);
    let (amount, reason) = if gap == 0 {
        (0, "at-target")
    } else if (gap > 0 && direction == "down") || (gap < 0 && direction == "up") {
        (0, "direction")
    } else if available == 0 {
        (0, "no-funds")
    } else if feasible < minimum {
        (0, "below-minimum")
    } else if available < capped {
        (feasible, "available-funds")
    } else if capped < gap.abs() {
        (feasible, "maximum")
    } else {
        (feasible, "target")
    };
    let signed = gap.signum() * amount;
    Ok(serde_json::json!({
        "as_of":day, "currency":"JPY", "direction":direction,
        "minimum_jpy":minimum.to_string(), "maximum_jpy":maximum.to_string(),
        "reason":reason, "signed_jpy":signed.to_string(),
        "target_jpy":target.to_string(), "gap_after_jpy":(gap-signed).to_string(),
        "plant":{"company":plant_code,"before":plant_cash.to_string(),"after":(plant_cash-signed).to_string()},
        "header":{"company":header_code,"before":header_cash.to_string(),"after":(header_cash+signed).to_string()}
    }))
}
