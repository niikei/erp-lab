use crate::{
    finance,
    store::{Posting, number},
};
use anyhow::{Result, bail, ensure};
use rusqlite::params;

fn cost(p: &Posting<'_>, sku: &str) -> Result<i64> {
    Ok(p.db
        .query_row("SELECT unit_cost FROM materials WHERE sku=?1", [sku], |r| {
            r.get(0)
        })?)
}

fn move_stock(p: &Posting<'_>, sku: &str, change: i64) -> Result<()> {
    if change < 0 {
        let on_hand: i64 = p.db.query_row(
            "SELECT coalesce(sum(quantity),0) FROM movements WHERE sku=?1",
            [sku],
            |r| r.get(0),
        )?;
        ensure!(
            on_hand >= -change,
            "insufficient {sku}: have {on_hand}, need {}",
            -change
        );
    }
    p.db.execute(
        "INSERT INTO movements VALUES (?1,?2,?3)",
        params![p.id, sku, change],
    )?;
    Ok(())
}

fn purchase(p: &Posting<'_>, vendor: &str, sku: &str, qty: i64) -> Result<()> {
    ensure!(
        sku == "KIT" || sku == "WHEEL",
        "purchase orders accept KIT or WHEEL"
    );
    p.db.execute(
        "INSERT INTO purchases VALUES (?1,?2,?3,?4)",
        params![p.id, vendor, sku, qty],
    )?;
    Ok(())
}

fn receive(p: &Posting<'_>, po: &str, qty: i64) -> Result<()> {
    let (sku, remaining): (String, i64) = p.db.query_row(
        "SELECT sku,quantity-(SELECT coalesce(sum(quantity),0) FROM receipts WHERE po=?1) FROM purchases WHERE doc=?1",
        [po],|r|Ok((r.get(0)?,r.get(1)?)))?;
    ensure!(
        qty <= remaining,
        "purchase order only has {remaining} outstanding"
    );
    p.db.execute(
        "INSERT INTO receipts VALUES (?1,?2,?3)",
        params![p.id, po, qty],
    )?;
    p.link(po)?;
    move_stock(p, &sku, qty)?;
    p.pair("1200", "2100", qty * cost(p, &sku)?)
}

fn bill(p: &Posting<'_>, receipt: &str, actual: i64) -> Result<()> {
    let (vendor, expected): (String, i64) = p.db.query_row(
        "SELECT o.vendor,r.quantity*m.unit_cost FROM receipts r JOIN purchases o ON o.doc=r.po
         JOIN materials m ON m.sku=o.sku WHERE r.doc=?1",
        [receipt],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    p.db.execute(
        "INSERT INTO supplier_bills VALUES (?1,?2)",
        params![p.id, receipt],
    )?;
    p.link(receipt)?;
    p.line("2100", expected)?;
    p.line("5200", actual - expected)?;
    p.line("2000", -actual)?;
    finance::item(p, "2000", &vendor, -actual)
}

fn due_date(p: &Posting<'_>, supplied: &[&str]) -> Result<()> {
    use crate::store::date;
    if let [due] = supplied {
        ensure!(date(due)? >= date(p.day)?, "due date precedes posting date");
        p.db.execute("INSERT INTO due_dates VALUES (?1,?2)", params![p.id, due])?;
    } else {
        let due: Option<String> =
            p.db.query_row("SELECT date(?1,'+30 days')", [p.day], |r| r.get(0))?;
        ensure!(due.is_some(), "net 30 due date exceeds supported calendar");
    }
    Ok(())
}

fn parts(p: &Posting<'_>) -> Result<Vec<(String, i64, i64)>> {
    let mut stmt=p.db.prepare("SELECT b.part,b.quantity,m.unit_cost FROM bom b JOIN materials m ON m.sku=b.part WHERE b.product='BIKE' ORDER BY b.part")?;
    Ok(stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?)
}

fn operate(p: &Posting<'_>, job: &str, step: &str, qty: i64) -> Result<()> {
    let planned: i64 =
        p.db.query_row("SELECT quantity FROM orders WHERE doc=?1", [job], |r| {
            r.get(0)
        })?;
    let done = |phase: &str| -> rusqlite::Result<i64> {
        p.db.query_row(
            "SELECT coalesce(sum(quantity),0) FROM operations WHERE job=?1 AND step=?2",
            params![job, phase],
            |r| r.get(0),
        )
    };
    let available = match step {
        "issue" => planned,
        "labor" => done("issue")?,
        "finish" => done("labor")?,
        _ => unreachable!(),
    } - done(step)?;
    ensure!(
        qty <= available,
        "{step} on order {job}: available {available}, requested {qty}"
    );
    p.db.execute(
        "INSERT INTO operations VALUES (?1,?2,?3,?4)",
        params![p.id, job, step, qty],
    )?;
    p.link(job)?;
    let parts = parts(p)?;
    let material_cost: i64 = parts.iter().map(|(_, count, price)| count * price).sum();
    let standard = cost(p, "BIKE")?;
    match step {
        "issue" => {
            for (sku, count, _) in parts {
                move_stock(p, &sku, -count * qty)?;
            }
            p.pair("1210", "1200", material_cost * qty)
        }
        "labor" => p.pair("1210", "1000", (standard - material_cost) * qty),
        "finish" => {
            move_stock(p, "BIKE", qty)?;
            p.pair("1220", "1210", standard * qty)
        }
        _ => unreachable!(),
    }
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("po", [vendor, sku, qty]) => purchase(p, vendor, sku, number(qty)?),
        ("receive", [po, qty]) => receive(p, po, number(qty)?),
        ("bill", [receipt, amount, due @ ..]) if due.len() <= 1 => {
            bill(p, receipt, number(amount)?)?;
            due_date(p, due)
        }
        ("order", [qty]) => {
            p.db.execute(
                "INSERT INTO orders VALUES (?1,?2)",
                params![p.id, number(qty)?],
            )?;
            Ok(())
        }
        ("issue" | "labor" | "finish", [job, qty]) => operate(p, job, kind, number(qty)?),
        ("ship", [customer, qty]) => {
            let qty = number(qty)?;
            move_stock(p, "BIKE", -qty)?;
            p.db.execute(
                "INSERT INTO shipments VALUES (?1,?2,?3)",
                params![p.id, customer, qty],
            )?;
            p.pair("5000", "1220", qty * cost(p, "BIKE")?)
        }
        ("invoice", [shipment, price, due @ ..]) if due.len() <= 1 => {
            let (customer, qty): (String, i64) = p.db.query_row(
                "SELECT customer,quantity FROM shipments WHERE doc=?1",
                [shipment],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            let value = qty * number(price)?;
            p.db.execute(
                "INSERT INTO sales_invoices VALUES (?1,?2)",
                params![p.id, shipment],
            )?;
            p.link(shipment)?;
            p.pair("1100", "4000", value)?;
            finance::item(p, "1100", &customer, value)?;
            due_date(p, due)
        }
        _ => bail!("unknown operation or wrong arguments for {kind}; run erp help"),
    }
}
