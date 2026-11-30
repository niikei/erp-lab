use crate::{
    finance,
    practice::voucher,
    store::{Posting, date, number},
};
use anyhow::{Result, bail, ensure};
use chrono::{Datelike, NaiveDate};
use rusqlite::params;

struct Asset {
    doc: String,
    cost: i64,
    residual: i64,
    life: i64,
    start: NaiveDate,
    accumulated: i64,
}

fn nonnegative(text: &str) -> Result<i64> {
    if text == "0" { Ok(0) } else { number(text) }
}

pub fn period(d: NaiveDate) -> i64 {
    i64::from(d.year()) * 12 + i64::from(d.month0())
}

fn asset(p: &Posting<'_>, tag: &str) -> Result<Asset> {
    let (doc,cost,residual,life,start,accumulated):(String,i64,i64,i64,String,i64)=p.db.query_row(
        "SELECT a.doc,a.cost,a.residual,a.useful_months,a.start_month,
         (SELECT coalesce(sum(v.amount),0) FROM depreciation v WHERE v.asset=a.doc)
         FROM asset_masters a WHERE tag=?1 AND NOT EXISTS (SELECT 1 FROM disposals z WHERE z.asset=a.doc)",
        [tag],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?)))?;
    Ok(Asset {
        doc,
        cost,
        residual,
        life,
        start: date(&format!("{start}-01"))?,
        accumulated,
    })
}

impl Asset {
    fn plan(&self, month: i64) -> i64 {
        let elapsed = (month - period(self.start) + 1).clamp(0, self.life);
        (self.cost - self.residual) * elapsed / self.life
    }
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    let day = date(p.day)?;
    match (kind, args) {
        (
            "acquire",
            [
                tag,
                vendor,
                reference,
                doc_date,
                due,
                cost,
                residual,
                life,
                start,
            ],
        ) => {
            let (cost, residual, life) = (number(cost)?, nonnegative(residual)?, number(life)?);
            ensure!(
                life <= 600 && residual < cost,
                "expected 1..600 months and salvage below cost"
            );
            let first = date(&format!("{start}-01"))?;
            ensure!(
                period(first) >= period(day),
                "first depreciation month precedes acquisition month"
            );
            ensure!(
                date(due)? >= date(doc_date)?,
                "due date precedes voucher date"
            );
            voucher(p, "AP", vendor, reference, doc_date)?;
            p.pair("1300", "2000", cost)?;
            finance::item(p, "2000", vendor, -cost)?;
            p.db.execute("INSERT INTO due_dates VALUES (?1,?2)", params![p.id, due])?;
            p.db.execute(
                "INSERT INTO asset_masters VALUES (?1,?2,?3,?4,?5,?6)",
                params![p.id, tag, cost, residual, life, start],
            )?;
            Ok(())
        }
        ("depreciate", [tag]) => {
            let a = asset(p, tag)?;
            let month_end = day
                .succ_opt()
                .is_some_and(|next| next.month() != day.month());
            let due_period = period(day) - i64::from(!month_end);
            let delta = a.plan(due_period) - a.accumulated;
            ensure!(delta > 0, "no depreciation due by this month end");
            p.pair("5500", "1310", delta)?;
            p.db.execute(
                "INSERT INTO depreciation VALUES (?1,?2,?3)",
                params![p.id, a.doc, delta],
            )?;
            p.link(&a.doc)
        }
        ("dispose", [tag, proceeds]) => {
            let a = asset(p, tag)?;
            // Midmonth retirements receive no charge for the disposal month.
            // A retirement on its last day requires that month's full charge.
            let month_end = day
                .succ_opt()
                .is_some_and(|next| next.month() != day.month());
            let required = a.plan(period(day) - i64::from(!month_end));
            ensure!(
                required == a.accumulated,
                "depreciation must be current before disposal (required {required})"
            );
            let proceeds = nonnegative(proceeds)?;
            p.line("1000", proceeds)?;
            p.line("1310", a.accumulated)?;
            p.line("1300", -a.cost)?;
            p.line("5510", a.cost - a.accumulated - proceeds)?;
            p.db.execute(
                "INSERT INTO disposals VALUES (?1,?2,?3)",
                params![p.id, a.doc, proceeds],
            )?;
            p.link(&a.doc)
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}

pub const REGISTER:&str="SELECT a.tag,a.doc AS acquisition,a.cost,a.residual,a.useful_months,a.start_month,
 coalesce((SELECT sum(v.amount) FROM depreciation v JOIN documents vd ON vd.id=v.doc WHERE v.asset=a.doc AND vd.day<=?1),0) AS accumulated,
 CASE WHEN z.doc IS NULL THEN a.cost-coalesce((SELECT sum(v.amount) FROM depreciation v JOIN documents vd ON vd.id=v.doc
 WHERE v.asset=a.doc AND vd.day<=?1),0) ELSE 0 END AS carrying_JPY,
 CASE WHEN z.doc IS NULL THEN 'active' ELSE 'disposed' END AS status
 FROM asset_masters a JOIN documents d ON d.id=a.doc
 LEFT JOIN (disposals z JOIN documents zd ON zd.id=z.doc AND zd.day<=?1) ON z.asset=a.doc
 WHERE d.day<=?1 ORDER BY a.tag";
