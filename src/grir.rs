use crate::store::Posting;
use anyhow::{Result, bail, ensure};
use rusqlite::{OptionalExtension, params};

pub const POSITIONS: &str = include_str!("grir_positions.sql");
pub const PENDING: &str = concat!(
    "SELECT receipt,po,vendor,sku,outstanding AS quantity,pending_invoice_JPY FROM (",
    include_str!("grir_positions.sql"),
    ") WHERE outstanding>0 ORDER BY receipt"
);

pub const HISTORY: &str = "WITH changes AS (
 SELECT r.po,max(d.seq) AS last_seq FROM grir_activity a
 JOIN receipts r ON r.doc=a.receipt JOIN documents d ON d.id=a.doc WHERE d.day<=?1 GROUP BY r.po
), posted AS (
 SELECT m.confirmation,m.doc FROM grir_maintenance m JOIN documents d ON d.id=m.doc WHERE d.day<=?1
), cancelled AS (
 SELECT c.maintenance,c.doc,c.reason FROM grir_cancellations c JOIN documents d ON d.id=c.doc WHERE d.day<=?1
)
SELECT c.doc AS confirmation,c.po,c.reference AS supplier_reference,d.day AS confirmed_on,
 c.quantity AS confirmed_quantity,c.amount AS confirmed_JPY,
 CASE WHEN z.doc IS NOT NULL THEN 'Cancelled' WHEN m.doc IS NOT NULL THEN 'Posted'
      WHEN ch.last_seq>d.seq THEN 'Outdated' ELSE 'Confirmed' END AS status,
 coalesce(m.doc,'') AS maintenance,coalesce(z.doc,'') AS cancellation,coalesce(z.reason,'') AS reason
FROM grir_confirmations c JOIN documents d ON d.id=c.doc JOIN changes ch ON ch.po=c.po
LEFT JOIN posted m ON m.confirmation=c.doc LEFT JOIN cancelled z ON z.maintenance=m.doc
WHERE d.day<=?1 ORDER BY d.seq";

fn confirm(p: &Posting<'_>, po: &str, reference: &str) -> Result<()> {
    let totals = format!(
        "SELECT coalesce(sum(outstanding),0),coalesce(sum(pending_invoice_JPY),0)
         FROM ({POSITIONS}) WHERE po=?2"
    );
    let (quantity, amount): (i64, i64) =
        p.db.query_row(&totals, [p.day, po], |row| Ok((row.get(0)?, row.get(1)?)))?;
    ensure!(
        quantity > 0,
        "no outstanding received quantity on purchase order {po}"
    );
    p.db.execute(
        "INSERT INTO grir_confirmations VALUES (?1,?2,?3,?4,?5)",
        params![p.id, po, reference, quantity, amount],
    )?;
    p.link(po)?;
    p.db.execute(
        "INSERT INTO links(doc,source)
         SELECT DISTINCT ?1,a.doc FROM grir_activity a
         JOIN receipts r ON r.doc=a.receipt WHERE r.po=?2",
        [p.id, po],
    )?;
    Ok(())
}

fn maintain(p: &Posting<'_>, confirmation: &str) -> Result<()> {
    let (po, status, amount): (String, String, i64) =
        p.db.query_row(
            &format!("SELECT po,status,confirmed_JPY FROM ({HISTORY}) WHERE confirmation=?2"),
            [p.day, confirmation],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("select a supplier confirmation"))?;
    ensure!(
        status == "Confirmed",
        "confirmation {confirmation} is {status}; review the current PO history"
    );
    p.db.execute(
        "INSERT INTO grir_maintenance VALUES (?1,?2)",
        [p.id, confirmation],
    )?;
    let allocate = format!(
        "INSERT INTO grir_allocations(maintenance,receipt,quantity)
         SELECT ?3,receipt,outstanding FROM ({POSITIONS}) WHERE po=?2 AND outstanding>0"
    );
    p.db.execute(&allocate, [p.day, &po, p.id])?;
    p.link(confirmation)?;
    p.pair("2100", "5200", amount)
}

fn cancel(p: &Posting<'_>, maintenance: &str, reason: &str) -> Result<()> {
    let (status, amount): (String, i64) =
        p.db.query_row(
            &format!("SELECT status,confirmed_JPY FROM ({HISTORY}) WHERE maintenance=?2"),
            [p.day, maintenance],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("select an account maintenance document"))?;
    ensure!(
        status == "Posted",
        "maintenance document {maintenance} is already cancelled"
    );
    p.db.execute(
        "INSERT INTO grir_cancellations VALUES (?1,?2,?3)",
        [p.id, maintenance, reason],
    )?;
    p.link(maintenance)?;
    p.pair("5200", "2100", amount)
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("grir-confirm", [po, reference]) => confirm(p, po, reference),
        ("grir-maintain", [confirmation]) => maintain(p, confirmation),
        ("grir-cancel", [maintenance, reason]) => cancel(p, maintenance, reason),
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
