use crate::{
    finance,
    store::{Posting, date, number},
};
use anyhow::{Result, bail, ensure};
use rusqlite::params;

pub fn voucher(
    p: &Posting<'_>,
    series: &str,
    party: &str,
    reference: &str,
    doc_date: &str,
) -> Result<()> {
    ensure!(
        date(doc_date)? <= date(p.day)?,
        "voucher date cannot follow the posting date in this lab"
    );
    p.db.execute(
        "INSERT INTO vouchers VALUES (?1,?2,?3,?4,?5)",
        params![p.id, series, party, reference, doc_date],
    )?;
    Ok(())
}

fn invoice(
    p: &Posting<'_>,
    kind: &str,
    party: &str,
    reference: &str,
    doc_date: &str,
    due: &str,
    amounts: &[&str],
) -> Result<()> {
    ensure!(
        date(due)? >= date(doc_date)?,
        "due date precedes voucher date"
    );
    let [amount, tax @ ..] = amounts else {
        bail!("expected an invoice amount")
    };
    let sale = kind == "ar-invoice";
    let (net, gross) = crate::taxes::invoice(p, sale, number(amount)?, tax)?;
    voucher(
        p,
        if sale { "AR" } else { "AP" },
        party,
        reference,
        doc_date,
    )?;
    if sale {
        p.line("1100", gross)?;
        p.line("4000", -net)?;
        finance::item(p, "1100", party, gross)?;
    } else {
        p.line("5100", net)?;
        p.line("2000", -gross)?;
        finance::item(p, "2000", party, -gross)?;
    }
    p.db.execute("INSERT INTO due_dates VALUES (?1,?2)", params![p.id, due])?;
    Ok(())
}

fn journal(p: &Posting<'_>, reference: &str, doc_date: &str, lines: &[&str]) -> Result<()> {
    ensure!(
        lines.len() >= 6 && lines.len().is_multiple_of(3),
        "enter at least two ACCOUNT D|C AMOUNT lines"
    );
    voucher(p, "journal", "L001", reference, doc_date)?;
    for (i, [assignment, side, value]) in lines.as_chunks::<3>().0.iter().enumerate() {
        let (code, center) = match assignment.split_once('.') {
            Some((code, center)) => (code, Some(center)),
            None => (*assignment, None),
        };
        ensure!(
            matches!(code, "1000" | "3000" | "4000" | "5100"),
            "account {code} is controlled by a business transaction"
        );
        let amount = number(value)?;
        p.line(
            code,
            match *side {
                "D" => amount,
                "C" => -amount,
                _ => bail!("expected D or C"),
            },
        )?;
        if let Some(center) = center {
            crate::centers::assign(p, i64::try_from(i + 1)?, code, center)?;
        }
    }
    Ok(())
}

pub fn blocked(p: &Posting<'_>, id: &str) -> Result<bool> {
    Ok(p.db.query_row(
        "SELECT coalesce((SELECT c.blocked FROM payment_controls c JOIN documents d ON c.doc=d.id
               WHERE c.item=?1 ORDER BY d.seq DESC LIMIT 1),0)",
        [id],
        |r| r.get(0),
    )?)
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("ar-invoice" | "ap-invoice", [party, reference, doc_date, due, amounts @ ..]) => {
            invoice(p, kind, party, reference, doc_date, due, amounts)
        }
        ("pool-lend" | "pool-borrow", [counterparty, bank_ref, amount]) => {
            voucher(p, "cash-pool", counterparty, bank_ref, p.day)?;
            let value = number(amount)?;
            if kind == "pool-lend" {
                p.pair("1160", "1000", value)
            } else {
                p.pair("1000", "2160", value)
            }
        }
        ("journal", [reference, doc_date, lines @ ..]) => journal(p, reference, doc_date, lines),
        ("block" | "release", [bill, reason]) => {
            let (account, _, amount) = finance::open(p.db, p.day, bill)?;
            ensure!(
                account == "2000" && amount < 0,
                "expected an outstanding payable"
            );
            let hold = kind == "block";
            ensure!(
                blocked(p, bill)? != hold,
                "invoice already has the requested payment status"
            );
            p.db.execute(
                "INSERT INTO payment_controls VALUES (?1,?2,?3,?4)",
                params![p.id, bill, hold, reason],
            )?;
            p.link(bill)
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
