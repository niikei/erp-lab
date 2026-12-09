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
 FROM links k JOIN documents d ON d.id=k.doc JOIN lines l ON l.doc=d.id AND l.account IN ('1160','2160')
 WHERE d.kind IN ('pool-repay','pool-collect') AND d.day<=?1 GROUP BY k.source
) SELECT d.id AS loan,d.kind AS original_action,v.party AS counterparty,v.reference AS bank_reference,
 abs(l.amount) AS principal_JPY,coalesce(r.returned,0) AS returned_JPY,
 abs(l.amount)-coalesce(r.returned,0) AS outstanding_principal_JPY
 FROM documents d JOIN vouchers v ON v.doc=d.id JOIN lines l ON l.doc=d.id AND l.account IN ('1160','2160')
 LEFT JOIN repayments r ON r.source=d.id WHERE d.kind IN ('pool-lend','pool-borrow') AND d.day<=?1";

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    let [source, reference, value, run @ ..] = args else {
        bail!("expected counterparty or original loan, bank reference and amount");
    };
    let amount = number(value)?;
    let (debit, mut credit, counterparty) = match kind {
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
    if !run.is_empty() {
        let ["F111", request, released, due, run_id, receiver] = run else {
            bail!("expected F111 REQUEST RELEASE_DAY DUE_DAY RUN_ID RECEIVER");
        };
        ensure!(
            matches!(kind, "pool-lend" | "pool-repay"),
            "only the payer can run F111"
        );
        ensure!(
            request
                .strip_prefix("PR-")
                .is_some_and(|n| n.len() >= 6 && n.bytes().all(|v| v.is_ascii_digit())),
            "invalid payment request number"
        );
        crate::store::key(run_id)?;
        crate::store::key(reference)?;
        ensure!(
            *reference != "NOTPROVIDED",
            "a traceable bank reference is required"
        );
        let paid = crate::store::date(p.day)?;
        ensure!(
            paid >= crate::store::date(released)? && paid >= crate::store::date(due)?,
            "支払日はリリース日と振替予定日の両方に達している必要があります。"
        );
        let company = crate::store::company(p.db)?;
        ensure!(
            matches!(
                (company.as_str(), *receiver),
                ("H001", "L001") | ("L001", "H001")
            ) && counterparty == *receiver,
            "受取会社と貸借相手が一致しません。"
        );
        let previous: Option<String> = p.db.query_row(
            "SELECT doc FROM transfer_payments WHERE request_id=?1 OR (run_day=?2 AND run_id=?3)",
            params![request,p.day,run_id], |r|r.get(0)).optional()?;
        if let Some(doc) = previous {
            bail!("依頼番号または同日の実行IDは消込伝票 {doc} で使用済みです。");
        }
        p.db.execute("INSERT INTO transfer_payments(doc,request_id,release_day,due_day,run_day,run_id,receiver) VALUES (?1,?2,?3,?4,?5,?6,?7)",params![p.id,request,released,due,p.day,run_id,receiver])?;
        credit = "2185";
    }
    voucher(p, "cash-pool", &counterparty, reference, p.day)?;
    p.pair(debit, credit, amount)
}

/// Book the bank movement only after a unique transaction-level debit is observed.
/// Reconciliation can then match the resulting bank posting in the normal worklist.
pub fn record_bank_debit(p: &Posting<'_>, args: &[&str]) -> Result<()> {
    let [payment, item] = args else {
        bail!("expected payment document and imported bank statement item");
    };
    ensure!(
        crate::cash_position::confirmed_item(p.db, p.day, payment)?
            .as_deref()
            .is_none_or(|s| s == *item)
            && crate::cash_position::confirmed_payment(p.db, p.day, item)?
                .as_deref()
                .is_none_or(|s| s == *payment),
        "資金照合で確認した支払と銀行明細を使用してください。"
    );
    let amount: Option<i64> = p.db.query_row(
        "SELECT -l.amount FROM transfer_payments t JOIN vouchers v ON v.doc=t.doc
        JOIN lines l ON l.doc=t.doc AND l.account='2185'
        JOIN bank_lines b ON b.doc=?2 AND b.amount=l.amount
        JOIN bank_statement_rows r ON r.doc=b.doc AND r.booking_day BETWEEN t.run_day AND ?3
        JOIN bank_statements s ON s.doc=r.statement AND s.account_id=(SELECT code || '-JPY' FROM company)
        JOIN bank_transaction_refs x ON x.item=b.doc AND x.end_to_end_id=v.reference AND x.batch_entry=0
        WHERE t.doc=?1 AND (SELECT count(*) FROM bank_transaction_refs a WHERE a.item=b.doc)=1
        AND NOT EXISTS(SELECT 1 FROM bank_matches m WHERE m.statement=b.doc
          AND NOT EXISTS(SELECT 1 FROM bank_resets z WHERE z.match_id=m.doc))",
        params![payment,item,p.day], |r| r.get(0)).optional()?;
    let amount = amount.ok_or_else(|| {
        anyhow::anyhow!(
            "支払会社の未照合の出金明細で、実行日以降の取引参照・金額・向きを確認してください。"
        )
    })?;
    p.db.execute(
        "INSERT INTO transfer_debits(doc,payment,statement_item) VALUES (?1,?2,?3)",
        [p.id, *payment, *item],
    )?;
    p.link(payment)?;
    p.link(item)?;
    p.pair("2185", "1000", amount)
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
