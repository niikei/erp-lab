use crate::store::{Posting, number};
use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, OptionalExtension, params};

// The residual item created by a reset document's target disappears on reset day.
// Links to items consumed by that target expire on the same date.
pub const OPEN: &str = "SELECT i.doc,i.account,i.party,i.amount FROM items i
 JOIN documents d ON d.id=i.doc
 WHERE d.day<=?1 AND NOT EXISTS (
   SELECT 1 FROM resets z JOIN documents zd ON zd.id=z.doc
   WHERE z.clearing=i.doc AND zd.day<=?1)
 AND NOT EXISTS (
   SELECT 1 FROM cleared_items c JOIN documents cd ON cd.id=c.clearing
   WHERE c.item=i.doc AND cd.day<=?1 AND NOT EXISTS (
     SELECT 1 FROM resets z JOIN documents zd ON zd.id=z.doc
     WHERE z.clearing=c.clearing AND zd.day<=?1))";

pub fn item(p: &Posting<'_>, account: &str, party: &str, amount: i64) -> Result<()> {
    p.db.execute(
        "INSERT INTO items VALUES (?1,?2,?3,?4)",
        params![p.id, account, party, amount],
    )?;
    Ok(())
}

pub fn open(db: &Connection, day: &str, id: &str) -> Result<(String, String, i64)> {
    let query = format!("SELECT account,party,amount FROM ({OPEN}) WHERE doc=?2");
    db.query_row(&query, params![day, id], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?))
    })
    .optional()?
    .ok_or_else(|| anyhow::anyhow!("{id} is not open on {day}"))
}

pub fn consume(p: &Posting<'_>, id: &str) -> Result<()> {
    p.db.execute(
        "INSERT INTO cleared_items VALUES (?1,?2)",
        params![p.id, id],
    )?;
    if id != p.id {
        p.link(id)?;
    }
    Ok(())
}

fn require_domestic(p: &Posting<'_>, id: &str) -> Result<()> {
    let foreign: bool = p.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM fx_invoices WHERE doc=?1)",
        [id],
        |r| r.get(0),
    )?;
    ensure!(
        !foreign,
        "use fx-receipt to settle a USD invoice at its payment rate"
    );
    Ok(())
}

fn settle(p: &Posting<'_>, kind: &str, ids: &[&str]) -> Result<()> {
    ensure!(
        ids.len() >= 2,
        "settlement requires an invoice and at least one payment"
    );
    let (account, party, mut net) = open(p.db, p.day, ids[0])?;
    ensure!(
        account == "1100" && net > 0,
        "first item must be a receivable"
    );
    require_domestic(p, ids[0])?;
    consume(p, ids[0])?;
    for id in &ids[1..] {
        let (acct, other, amount) = open(p.db, p.day, id)?;
        ensure!(
            acct == account && other == party && amount < 0,
            "payment must be a credit for the same customer"
        );
        net = net
            .checked_add(amount)
            .ok_or_else(|| anyhow::anyhow!("settlement exceeds amount limit"))?;
        consume(p, id)?;
    }
    if kind == "residual" {
        ensure!(net > 0, "residual balance must be positive");
        item(p, &account, &party, net)?;
    } else {
        ensure!(
            net == 0,
            "unsettled difference {net}; use residual for a positive difference"
        );
    }
    Ok(())
}

fn reset(p: &Posting<'_>, clearing: &str) -> Result<()> {
    let kind: String =
        p.db.query_row("SELECT kind FROM documents WHERE id=?1", [clearing], |r| {
            r.get(0)
        })?;
    ensure!(
        kind == "clear" || kind == "residual",
        "only customer clearing can be reset"
    );
    if kind == "residual" {
        open(p.db, p.day, clearing)?;
    }
    p.db.execute("INSERT INTO resets VALUES (?1,?2)", params![p.id, clearing])?;
    p.link(clearing)
}

fn reverse(p: &Posting<'_>, original: &str, negative: bool) -> Result<()> {
    let kind: String =
        p.db.query_row("SELECT kind FROM documents WHERE id=?1", [original], |r| {
            r.get(0)
        })?;
    ensure!(
        matches!(
            kind.as_str(),
            "cash" | "expense" | "capital" | "journal" | "distribute"
        ),
        "reverse supports cash, expense, capital, journal and distribute"
    );
    if negative {
        ensure!(
            matches!(kind.as_str(), "expense" | "journal" | "capital"),
            "negative reversal supports original G/L journals, expenses and capital contributions"
        );
    }
    crate::centers::check_reversible(p, original)?;
    p.db.execute(
        "INSERT INTO reversals VALUES (?1,?2)",
        params![p.id, original],
    )?;
    p.db.execute(
        "INSERT INTO lines SELECT ?1,ordinal,account,-amount FROM lines WHERE doc=?2",
        params![p.id, original],
    )?;
    crate::centers::reverse_assignments(p, original)?;
    if kind == "cash" {
        let (acct, party, amount) = open(p.db, p.day, original)?;
        item(p, &acct, &party, -amount)?;
        consume(p, original)?;
        consume(p, p.id)?;
        Ok(())
    } else {
        p.link(original)
    }
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("capital", [amount]) => p.pair("1000", "3000", number(amount)?),
        ("expense", [amount]) => p.pair("5100", "1000", number(amount)?),
        ("cash", [party, amount, reference @ ..]) if reference.len() <= 1 => {
            let amount = number(amount)?;
            if let [invoice] = reference {
                require_domestic(p, invoice)?;
                let (acct, other, value) = open(p.db, p.day, invoice)?;
                ensure!(
                    acct == "1100" && other == *party && value > 0,
                    "invoice reference must be an open receivable of this customer"
                );
                p.link(invoice)?;
            }
            p.pair("1000", "1100", amount)?;
            item(p, "1100", party, -amount)
        }
        ("clear" | "residual", ids) => settle(p, kind, ids),
        ("reset", [clearing]) => reset(p, clearing),
        ("reverse", [original]) => reverse(p, original, false),
        ("negative-reverse", [original, reason]) => {
            ensure!(
                matches!(*reason, "DUPLICATE" | "WRONG-ACCOUNT"),
                "choose reversal reason DUPLICATE or WRONG-ACCOUNT"
            );
            reverse(p, original, true)
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}

pub fn due_date(p: &Posting<'_>, supplied: &[&str]) -> Result<()> {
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
