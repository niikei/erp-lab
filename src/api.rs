use crate::{report, store};
use anyhow::{Result, anyhow, bail, ensure};
use rusqlite::{Connection, params};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BankFileRequest {
    day: String,
    xml: String,
    commit: bool,
}

fn grid(text: &str) -> Value {
    let mut lines = text.lines();
    let columns: Vec<_> = lines.next().unwrap_or_default().split('\t').collect();
    let rows: Vec<Vec<_>> = lines.map(|line| line.split('\t').collect()).collect();
    json!({ "columns": columns, "rows": rows })
}

pub fn read(db: &Connection, route: &str, query: &str) -> Result<Value> {
    let q: HashMap<_, _> = form_urlencoded::parse(query.as_bytes()).collect();
    let field = |k: &str| {
        q.get(k)
            .map(|v| v.as_ref())
            .ok_or_else(|| anyhow!("missing {k}"))
    };
    if route == "/api/context" {
        let (latest, closed): (Option<String>, Option<String>) = db.query_row(
            "SELECT max(day), (SELECT max(last_day) FROM periods) FROM documents",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let mut stmt = db.prepare("SELECT last_day FROM periods ORDER BY last_day DESC")?;
        let periods = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let next = match (latest.as_deref(), closed.as_deref()) {
            (Some(d), Some(c)) if d == c => store::date(d)?
                .succ_opt()
                .map(|day| day.to_string())
                .filter(|s| s.len() == 10),
            _ => latest.clone(),
        };
        return Ok(
            json!({"latest":latest,"periods":periods,"next":next,"company":store::company(db)?,"currency":"JPY"}),
        );
    }
    let day = field("day")?;
    store::date(day)?;
    let ledger = crate::ledger::Ledger::parse(q.get("ledger").map(|s| s.as_ref()).unwrap_or("0L"))?;
    match route {
        "/api/overview" => Ok(
            json!({"trial":grid(&report::run(db, day, "trial")?), "income":grid(&report::run(db, day, "income")?), "review":grid(&report::run(db, day, "close-review")?)}),
        ),
        "/api/report" => {
            let name = field("name")?;
            ensure!(name != "all", "select one report");
            if name == "purchase-history"
                && let Some(po) = q.get("po")
            {
                return Ok(grid(&crate::procurement::purchase_history(
                    db,
                    day,
                    Some(po),
                )?));
            }
            Ok(grid(&report::run_in(db, day, name, ledger)?))
        }
        "/api/bank-balances" => crate::bank_balances::at(db, day, field("through")?),
        "/api/cash-position" => crate::cash_position::at(db, day),
        "/api/cash-forecast" => {
            ensure!(
                ledger == crate::ledger::Ledger::Base,
                "cash forecast uses the leading ledger"
            );
            let requests: Vec<crate::cash_flow::PaymentRequest> =
                serde_json::from_str(q.get("requests").map(|s| s.as_ref()).unwrap_or("[]"))?;
            crate::cash_flow::analyze(
                db,
                day,
                field("until")?,
                field("reserve")?.parse()?,
                &requests,
            )
        }
        "/api/pool-interest" => Ok(serde_json::to_value(crate::pool_interest::quote(
            db,
            day,
            field("loan")?,
            field("from")?,
            field("until")?,
        )?)?),
        "/api/posting-period" => {
            let posting = field("posting")?;
            let date = store::date(posting)?;
            let first = store::covering_close(db, posting, day)?;
            let latest: Option<String> = db.query_row(
                "SELECT max(last_day) FROM periods WHERE last_day<=?1",
                [day],
                |r| r.get(0),
            )?;
            Ok(
                json!({"company":store::company(db)?, "asOf":day, "postingDate":posting,
                "period":date.format("%Y-%m").to_string(), "closedThrough":latest,
                "coveringClose":first.map(|(through,id)|json!({"through":through,"id":id})),
                "history":grid(&report::run(db,day,"posting-periods")?)}),
            )
        }
        "/api/statement-comparison" => {
            let other = q
                .get("comparison_ledger")
                .map(|s| crate::ledger::Ledger::parse(s))
                .transpose()?
                .unwrap_or(ledger);
            Ok(grid(&crate::statement::compare(
                db,
                day,
                ledger,
                field("comparison_day")?,
                other,
            )?))
        }
        "/api/gl-items" => Ok(grid(&crate::gl_items::items(
            db,
            day,
            ledger,
            Some(field("code")?),
            q.get("status").map(|s| s.as_ref()).unwrap_or("ALL"),
            q.get("from").map(|s| s.as_ref()),
            q.get("po").map(|s| s.as_ref()),
        )?)),
        "/api/account-periods" => Ok(grid(&report::account_periods(
            db,
            day,
            field("code")?,
            ledger,
        )?)),
        "/api/account" => {
            let code = field("code")?;
            let result = match q.get("period") {
                Some(period) => report::account_period_items(db, day, code, ledger, period)?,
                None => report::account(db, day, code, ledger)?,
            };
            Ok(grid(&result))
        }
        "/api/journal-entry" => {
            let id = field("id")?;
            db.execute_batch(include_str!("training.sql"))?;
            let header = db.query_row(
                "SELECT h.BUKRS,h.GJAHR,h.BELNR,h.XBLNR,d.day,coalesce(v.doc_date,d.day),d.kind
                 FROM temp.BKPF h JOIN documents d ON d.id=h.LAB_ID
                 LEFT JOIN vouchers v ON v.doc=d.id WHERE d.id=?1 AND d.day<=?2",
                [id, day],
                |r| {
                    Ok(json!({
                        "company": r.get::<_, String>(0)?,
                        "year": r.get::<_, String>(1)?,
                        "number": r.get::<_, String>(2)?,
                        "reference": r.get::<_, String>(3)?,
                        "postingDate": r.get::<_, String>(4)?,
                        "documentDate": r.get::<_, String>(5)?,
                        "kind": r.get::<_, String>(6)?,
                    }))
                },
            )?;
            let items = report::table(
                db,
                "SELECT f.ordinal,f.account,a.name,f.debit_figure,f.credit_figure,f.amount
                 FROM posting_figures f JOIN accounts a ON a.code=f.account
                 WHERE f.doc=?1 AND f.ledger='0L' ORDER BY f.ordinal",
                [id],
            )?;
            Ok(json!({"header":header,"items":grid(&items)}))
        }
        "/api/trace" => {
            let tables = report::trace_tables(db, field("id")?, day)?;
            Ok(
                json!({"header":grid(&tables[0]),"entries":grid(&tables[1]),"sources":grid(&tables[2]),"subsequent":grid(&tables[3]),"centers":grid(&tables[4])}),
            )
        }
        "/api/documents" => {
            let search = q.get("q").map(|s| s.as_ref()).unwrap_or("");
            let page = q
                .get("page")
                .map(|s| s.parse::<u32>())
                .transpose()?
                .unwrap_or(0);
            let filter = "FROM documents WHERE day<=?1 AND (instr(lower(id),lower(?2))>0 OR instr(lower(kind),lower(?2))>0 OR instr(lower(arguments),lower(?2))>0)";
            let count: i64 =
                db.query_row(&format!("SELECT count(*) {filter}"), [day, search], |r| {
                    r.get(0)
                })?;
            let sql = format!(
                "SELECT day,id,kind,arguments {filter} ORDER BY seq DESC LIMIT 50 OFFSET ?3"
            );
            let mut result = grid(&report::table(
                db,
                &sql,
                params![day, search, i64::from(page) * 50],
            )?);
            result["count"] = json!(count);
            Ok(result)
        }
        _ => bail!("unknown endpoint"),
    }
}

pub fn write(db: &mut Connection, route: &str, data: &[u8]) -> Result<Value> {
    if route == "/api/bank-file" {
        let input: BankFileRequest = serde_json::from_slice(data)?;
        let result = crate::bank_file::import(db, &input.day, &input.xml, input.commit)?;
        return Ok(
            json!({"status":result.status,"document":result.document,"event":result.event,"entries":grid(&result.detail),
                "reported_available":result.reported_available.map(|v|v.to_string())}),
        );
    }
    let tokens: Vec<String> = serde_json::from_slice(data)?;
    let input: Vec<_> = tokens.iter().map(String::as_str).collect();
    match route {
        "/api/simulate" => {
            let p = store::simulate(db, &input)?;
            Ok(
                json!({"existing":p.existing, "entries":grid(&p.entries),"movements":grid(&p.movements),
              "clearing":grid(&p.clearing),"controls":grid(&p.controls),"dunning":grid(&p.dunning),
              "payments":grid(&p.payments),"centers":grid(&p.centers),"advances":grid(&p.advances)}),
            )
        }
        "/api/post" => Ok(json!({"posted":store::post(db,&input)?})),
        _ => bail!("unknown posting route"),
    }
}
