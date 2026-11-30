use crate::{
    finance,
    store::{Posting, date, number},
};
use anyhow::{Context, Result, bail, ensure};
use rusqlite::{Connection, params};

pub const REQUESTS: &str =
    "SELECT r.doc AS request,r.supplier,r.reference,r.due,r.amount AS requested_JPY,
    coalesce(p.paid,0) AS paid_JPY,r.amount-coalesce(p.paid,0) AS outstanding_JPY
    FROM advance_requests r JOIN documents d ON d.id=r.doc
    LEFT JOIN (SELECT a.request,sum(a.amount) AS paid FROM supplier_advances a
      JOIN documents t ON t.id=a.doc WHERE t.day<=?1 GROUP BY a.request) p ON p.request=r.doc
    WHERE d.day<=?1 ORDER BY d.seq";

pub const LOTS: &str =
    "SELECT a.doc AS advance,a.supplier,a.reference,coalesce(a.request,'') AS request,
    a.amount AS paid_JPY,coalesce(c.used,0) AS applied_JPY,coalesce(f.refund,0) AS refunded_JPY,
    a.amount-coalesce(c.used,0)-coalesce(f.refund,0) AS available_JPY
    FROM supplier_advances a JOIN documents d ON d.id=a.doc
    LEFT JOIN (SELECT x.advance,sum(x.amount) AS used FROM advance_applications x
      JOIN documents t ON t.id=x.doc WHERE t.day<=?1 GROUP BY x.advance) c ON c.advance=a.doc
    LEFT JOIN (SELECT x.advance,sum(x.amount) AS refund FROM advance_refunds x
      JOIN documents t ON t.id=x.doc WHERE t.day<=?1 GROUP BY x.advance) f ON f.advance=a.doc
    WHERE d.day<=?1 ORDER BY d.seq";

fn pay(
    p: &Posting<'_>,
    supplier: &str,
    reference: &str,
    request: Option<&str>,
    amount: i64,
) -> Result<()> {
    p.db.execute(
        "INSERT INTO supplier_advances VALUES (?1,?2,?3,?4,?5)",
        params![p.id, supplier, reference, request, amount],
    )?;
    if let Some(id) = request {
        p.link(id)?;
    }
    p.pair("1150", "1000", amount)
}

fn available(p: &Posting<'_>, advance: &str, amount: i64) -> Result<String> {
    let (supplier, rest): (String, i64) =
        p.db.query_row(
            &format!("SELECT supplier,available_JPY FROM ({LOTS}) WHERE advance=?2"),
            params![p.day, advance],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .with_context(|| format!("could not read supplier down payment {advance}"))?;
    ensure!(
        amount <= rest,
        "amount exceeds available down payment {rest}"
    );
    Ok(supplier)
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("advance-request", [supplier, reference, due, value]) => {
            date(due)?;
            p.db.execute(
                "INSERT INTO advance_requests VALUES (?1,?2,?3,?4,?5)",
                params![p.id, supplier, reference, due, number(value)?],
            )?;
        }
        ("advance-direct", [supplier, reference, value]) => {
            pay(p, supplier, reference, None, number(value)?)?;
        }
        ("advance-pay", [request, value]) => {
            let amount = number(value)?;
            let (supplier, reference, rest): (String, String, i64) = p.db.query_row(
                &format!(
                    "SELECT supplier,reference,outstanding_JPY FROM ({REQUESTS}) WHERE request=?2"
                ),
                params![p.day, request],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            ).with_context(|| format!("could not read down payment request {request}"))?;
            ensure!(amount <= rest, "amount exceeds unfunded request {rest}");
            pay(p, &supplier, &reference, Some(request), amount)?;
        }
        ("advance-apply", [advance, invoice, value]) => {
            let amount = number(value)?;
            let supplier = available(p, advance, amount)?;
            let (account, party, face) = finance::open(p.db, p.day, invoice)?;
            ensure!(
                account == "2000" && face < 0 && party == supplier,
                "expected an open invoice for the same supplier"
            );
            let offsets = crate::discounts::open_notes(p.db, p.day, invoice)?;
            let remaining = -face - offsets.iter().map(|(_, v)| *v).sum::<i64>();
            ensure!(
                amount <= remaining,
                "amount exceeds remaining invoice {remaining}"
            );
            p.pair("2000", "1150", amount)?;
            finance::item(p, "2000", &supplier, amount)?;
            p.db.execute(
                "INSERT INTO advance_applications VALUES (?1,?2,?3,?4)",
                params![p.id, advance, invoice, amount],
            )?;
            p.link(advance)?;
            p.link(invoice)?;
        }
        ("advance-refund", [advance, value]) => {
            let amount = number(value)?;
            available(p, advance, amount)?;
            p.pair("1000", "1150", amount)?;
            p.db.execute(
                "INSERT INTO advance_refunds VALUES (?1,?2,?3)",
                params![p.id, advance, amount],
            )?;
            p.link(advance)?;
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
    Ok(())
}

pub fn preview(db: &Connection, day: &str, id: &str, kind: &str) -> Result<String> {
    let query = match kind {
        "advance-request" => format!("SELECT * FROM ({REQUESTS}) WHERE request=?2"),
        "advance-pay" | "advance-direct" => format!("SELECT * FROM ({LOTS}) WHERE advance=?2"),
        "advance-refund" | "advance-apply" => format!(
            "SELECT * FROM ({LOTS}) WHERE advance IN (SELECT source FROM links WHERE doc=?2)"
        ),
        _ => return Ok(String::new()),
    };
    crate::report::table(db, &query, params![day, id])
}
