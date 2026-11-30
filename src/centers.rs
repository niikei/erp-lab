use crate::{
    report::table,
    store::{Posting, number},
};
use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::BTreeMap;

pub fn assign(p: &Posting<'_>, ordinal: i64, account: &str, center: &str) -> Result<()> {
    ensure!(
        account == "5100",
        "center assignments in this chart require operating expense 5100"
    );
    let exists: bool = p.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM cost_centers WHERE code=?1)",
        [center],
        |r| r.get(0),
    )?;
    ensure!(
        exists,
        "unknown cost center {center}; choose UTIL, ASSY, FINISH or PACK"
    );
    p.db.execute(
        "INSERT INTO center_assignments VALUES (?1,?2,?3)",
        params![p.id, ordinal, center],
    )?;
    Ok(())
}

struct Share<'a> {
    center: &'a str,
    weight: i64,
    amount: i64,
    remainder: i128,
}

// Largest remainders use exact integer arithmetic. A tied yen goes to the
// alphabetically first center, independent of the order of the input evidence.
fn split<'a>(total: i64, sender: &str, pairs: &'a [&str]) -> Result<Vec<Share<'a>>> {
    ensure!(
        pairs.len() >= 4 && pairs.len().is_multiple_of(2),
        "specify at least two distinct receiver and weight pairs"
    );
    let mut weights = BTreeMap::new();
    for [center, weight] in pairs.as_chunks::<2>().0 {
        ensure!(
            *center != sender && weights.insert(*center, number(weight)?).is_none(),
            "each receiver must be unique and different from the sender"
        );
    }
    let denominator: i128 = weights.values().map(|w| i128::from(*w)).sum();
    let mut shares = Vec::new();
    for (center, weight) in weights {
        let product = i128::from(total) * i128::from(weight);
        shares.push(Share {
            center,
            weight,
            amount: (product / denominator).try_into()?,
            remainder: product % denominator,
        });
    }
    let left = usize::try_from(total - shares.iter().map(|s| s.amount).sum::<i64>())?;
    shares.sort_by(|a, b| b.remainder.cmp(&a.remainder).then(a.center.cmp(b.center)));
    for share in shares.iter_mut().take(left) {
        share.amount += 1
    }
    shares.sort_by_key(|s| s.center);
    Ok(shares)
}

pub fn distribute(p: &Posting<'_>, args: &[&str]) -> Result<()> {
    let [source, line, pairs @ ..] = args else {
        bail!("expected source document, line, and receivers with weights")
    };
    let line = number(line)?;
    let (account, amount, sender): (String, i64, String) = p.db.query_row(
        "SELECT l.account,l.amount,c.center FROM lines l JOIN center_assignments c USING(doc,ordinal)
         JOIN documents d ON d.id=l.doc WHERE l.doc=?1 AND l.ordinal=?2 AND l.amount>0 AND d.kind='journal'
         AND NOT EXISTS(SELECT 1 FROM reversals WHERE original=d.id)",
        params![source,line], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?))
    ).optional()?.ok_or_else(|| anyhow::anyhow!("select an unreversed primary cost debit with a cost center"))?;
    let active: bool = p.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM center_distributions a WHERE a.source_doc=?1 AND a.source_line=?2
         AND NOT EXISTS(SELECT 1 FROM reversals r WHERE r.original=a.doc))",params![source,line],|r|r.get(0))?;
    ensure!(!active, "source line has an active distribution");
    let shares = split(amount, &sender, pairs)?;
    p.db.execute(
        "INSERT INTO center_distributions VALUES (?1,?2,?3)",
        params![p.id, source, line],
    )?;
    p.line(&account, -amount)?;
    assign(p, 1, &account, &sender)?;
    let mut ordinal = 1;
    for share in shares {
        p.db.execute(
            "INSERT INTO distribution_receivers VALUES (?1,?2,?3,?4)",
            params![p.id, share.center, share.weight, share.amount],
        )?;
        if share.amount > 0 {
            ordinal += 1;
            p.line(&account, share.amount)?;
            assign(p, ordinal, &account, share.center)?;
        }
    }
    p.link(source)
}

pub fn check_reversible(p: &Posting<'_>, original: &str) -> Result<()> {
    let active: bool = p.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM center_distributions a
        WHERE a.source_doc=?1 AND NOT EXISTS(SELECT 1 FROM reversals r WHERE r.original=a.doc))",
        [original],
        |r| r.get(0),
    )?;
    ensure!(
        !active,
        "reverse active distributions before reversing their source journal"
    );
    Ok(())
}

pub fn reverse_assignments(p: &Posting<'_>, original: &str) -> Result<()> {
    p.db.execute("INSERT INTO center_assignments SELECT ?1,ordinal,center FROM center_assignments WHERE doc=?2", [p.id,original])?;
    Ok(())
}

pub fn detail(db: &Connection, id: &str) -> Result<String> {
    table(db,"SELECT l.ordinal,l.account,c.center,l.amount AS signed_JPY
        FROM center_assignments c JOIN lines l USING(doc,ordinal) WHERE c.doc=?1 ORDER BY l.ordinal", [id])
}

pub fn report(db: &Connection, day: &str, name: &str) -> Result<String> {
    let statement = match name {
        "center-actuals" => "SELECT l.account,coalesce(c.center,'UNASSIGNED') AS center,
            sum(CASE WHEN d.day>=date(?1,'start of month') THEN l.amount ELSE 0 END) AS month_to_date_JPY,
            sum(l.amount) AS as_of_JPY FROM lines l JOIN documents d ON d.id=l.doc
            LEFT JOIN center_assignments c USING(doc,ordinal)
            WHERE d.day<=?1 AND l.account='5100' GROUP BY l.account,c.center ORDER BY center",
        "center-lines" => "SELECT d.day,l.doc,l.ordinal,l.account,coalesce(c.center,'UNASSIGNED') AS center,
            l.amount AS signed_JPY FROM lines l JOIN documents d ON d.id=l.doc LEFT JOIN center_assignments c USING(doc,ordinal)
            WHERE d.day<=?1 AND l.account='5100' ORDER BY d.seq,l.ordinal",
        "distribution" => "SELECT d.day,a.doc,a.source_doc,a.source_line,c.center AS sender,r.center AS receiver,
            r.weight,r.amount AS allocated_JPY, CASE WHEN rd.day<=?1 THEN rd.id END AS reversal
            FROM center_distributions a JOIN documents d ON d.id=a.doc
            JOIN center_assignments c ON (c.doc,c.ordinal)=(a.source_doc,a.source_line)
            JOIN distribution_receivers r ON r.distribution=a.doc
            LEFT JOIN reversals v ON v.original=a.doc LEFT JOIN documents rd ON rd.id=v.doc
            WHERE d.day<=?1 ORDER BY d.seq,r.center",
        _ => bail!("unknown cost center report"),
    };
    table(db, statement, [day])
}
