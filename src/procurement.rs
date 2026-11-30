use crate::{
    factory, finance,
    store::{Posting, number},
    taxes,
};
use anyhow::{Result, bail, ensure};
use rusqlite::params;

pub const GRIR:&str="WITH invoiced AS (SELECT b.receipt,sum(b.quantity) AS qty FROM supplier_bills b
 JOIN documents d ON d.id=b.doc WHERE d.day<=?1 GROUP BY b.receipt),
 remaining AS (SELECT r.doc AS receipt,r.po,o.vendor,o.sku,r.quantity-coalesce(i.qty,0) AS quantity,t.unit_price
 FROM receipts r JOIN documents d ON d.id=r.doc JOIN purchases o ON o.doc=r.po
 JOIN purchase_terms t ON t.po=o.doc LEFT JOIN invoiced i ON i.receipt=r.doc WHERE d.day<=?1)
 SELECT receipt,po,vendor,sku,quantity,quantity*unit_price AS pending_invoice_JPY FROM remaining WHERE quantity>0 ORDER BY receipt";

pub const HISTORY:&str="WITH deliveries AS (SELECT r.po,sum(r.quantity) AS qty FROM receipts r JOIN documents d ON d.id=r.doc
 WHERE d.day<=?1 GROUP BY r.po), invoiced AS (SELECT r.po,sum(b.quantity) AS qty FROM supplier_bills b
 JOIN receipts r ON r.doc=b.receipt JOIN documents d ON d.id=b.doc WHERE d.day<=?1 GROUP BY r.po)
 SELECT o.doc AS po,o.vendor,o.sku,o.quantity AS ordered,coalesce(r.qty,0) AS received,coalesce(b.qty,0) AS invoiced,
 o.quantity-coalesce(r.qty,0) AS pending_delivery,coalesce(r.qty,0)-coalesce(b.qty,0) AS pending_invoice,
 t.unit_price AS order_unit_JPY,t.tolerance_bps FROM purchases o JOIN documents d ON d.id=o.doc
 JOIN purchase_terms t ON t.po=o.doc LEFT JOIN deliveries r ON r.po=o.doc LEFT JOIN invoiced b ON b.po=o.doc
 WHERE d.day<=?1 ORDER BY d.seq";

pub const CHECKS: &str =
    "SELECT d.day,b.doc,b.receipt,r.po,b.quantity,b.quantity*t.unit_price AS expected_JPY,
 b.net_amount AS invoice_net_JPY,b.net_amount-b.quantity*t.unit_price AS variance_JPY,
 coalesce(c.reason,'') AS initial_block FROM supplier_bills b JOIN documents d ON d.id=b.doc
 JOIN receipts r ON r.doc=b.receipt JOIN purchase_terms t ON t.po=r.po
 LEFT JOIN payment_controls c ON c.doc=b.doc AND c.item=b.doc WHERE d.day<=?1 ORDER BY d.seq";

fn purchase(p: &Posting<'_>, vendor: &str, sku: &str, qty: i64, terms: &[&str]) -> Result<()> {
    ensure!(
        matches!(sku, "KIT" | "WHEEL"),
        "purchase orders accept KIT or WHEEL"
    );
    let price = match terms.first() {
        Some(value) => number(value)?,
        None => factory::cost(p, sku)?,
    };
    let tolerance = terms.get(1).map(|v| v.parse::<i64>()).transpose()?;
    ensure!(
        terms.len() <= 2 && tolerance.is_none_or(|v| (0..=10000).contains(&v)),
        "supply price and optional tolerance 0..10000 basis points"
    );
    p.db.execute(
        "INSERT INTO purchases VALUES (?1,?2,?3,?4)",
        params![p.id, vendor, sku, qty],
    )?;
    p.db.execute(
        "INSERT INTO purchase_terms VALUES (?1,?2,?3)",
        params![p.id, price, tolerance],
    )?;
    Ok(())
}

fn receive(p: &Posting<'_>, po: &str, qty: i64) -> Result<()> {
    let (sku,price,remaining):(String,i64,i64)=p.db.query_row(
        "SELECT sku,t.unit_price,quantity-(SELECT coalesce(sum(quantity),0) FROM receipts WHERE po=?1)
         FROM purchases o JOIN purchase_terms t ON t.po=o.doc WHERE o.doc=?1",[po],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
    ensure!(
        qty <= remaining,
        "purchase order only has {remaining} outstanding"
    );
    p.db.execute(
        "INSERT INTO receipts VALUES (?1,?2,?3)",
        params![p.id, po, qty],
    )?;
    p.link(po)?;
    factory::move_stock(p, &sku, qty)?;
    let inventory = qty * factory::cost(p, &sku)?;
    let accrual = qty * price;
    p.line("1200", inventory)?;
    p.line("2100", -accrual)?;
    p.line("5200", accrual - inventory)
}

fn bill(
    p: &Posting<'_>,
    receipt: &str,
    qty: Option<i64>,
    amount: i64,
    options: &[&str],
) -> Result<()> {
    let (vendor,price,limit,remaining):(String,i64,Option<i64>,i64)=p.db.query_row(
        "SELECT o.vendor,t.unit_price,t.tolerance_bps,r.quantity-(SELECT coalesce(sum(b.quantity),0) FROM supplier_bills b WHERE b.receipt=r.doc)
        FROM receipts r JOIN purchases o ON o.doc=r.po JOIN purchase_terms t ON t.po=o.doc WHERE r.doc=?1",
        [receipt], |r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?)))?;
    let qty = qty.unwrap_or(remaining);
    ensure!(
        qty > 0 && qty <= remaining,
        "receipt {receipt} has {remaining} units left to invoice"
    );
    let (due, tax) = match options.len() {
        0 | 2 => (&options[..0], options),
        1 | 3 => options.split_at(1),
        _ => bail!("supply optional due date and optional tax code with NET or GROSS"),
    };
    let (net, gross) = taxes::invoice(p, false, amount, tax)?;
    let expected = qty * price;
    p.db.execute(
        "INSERT INTO supplier_bills VALUES (?1,?2,?3,?4)",
        params![p.id, receipt, qty, net],
    )?;
    p.link(receipt)?;
    p.line("2100", expected)?;
    p.line("5200", net - expected)?;
    p.line("2000", -gross)?;
    finance::item(p, "2000", &vendor, -gross)?;
    finance::due_date(p, due)?;
    if limit.is_some_and(|bps| {
        i128::from(net - expected) * 10000 > i128::from(expected) * i128::from(bps)
    }) {
        p.db.execute(
            "INSERT INTO payment_controls VALUES (?1,?1,1,'price-variance')",
            [p.id],
        )?;
    }
    Ok(())
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("po", [vendor, sku, qty, terms @ ..]) => purchase(p, vendor, sku, number(qty)?, terms),
        ("receive", [po, qty]) => receive(p, po, number(qty)?),
        ("bill", [receipt, amount, rest @ ..]) => bill(p, receipt, None, number(amount)?, rest),
        ("bill-part", [receipt, qty, amount, rest @ ..]) => {
            bill(p, receipt, Some(number(qty)?), number(amount)?, rest)
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
