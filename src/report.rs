pub use crate::gl_items::items as gl_items;
pub use crate::year_end::account_periods;
use crate::{finance::OPEN, ledger::Ledger};
use anyhow::{Result, ensure};
use rusqlite::{Connection, Params, types::ValueRef};
use std::fmt::Write;

pub(crate) fn table(db: &Connection, sql: &str, args: impl Params) -> Result<String> {
    let mut stmt = db.prepare(sql)?;
    let columns = stmt.column_count();
    let mut text = stmt.column_names().collect::<Vec<_>>().join("\t");
    text.push('\n');
    let mut rows = stmt.query(args)?;
    while let Some(row) = rows.next()? {
        for i in 0..columns {
            if i > 0 {
                text.push('\t');
            }
            match row.get_ref(i)? {
                ValueRef::Null => (),
                ValueRef::Integer(n) => write!(text, "{n}")?,
                ValueRef::Text(s) => text.push_str(std::str::from_utf8(s)?),
                _ => anyhow::bail!("invalid report cell"),
            }
        }
        text.push('\n');
    }
    Ok(text)
}

struct Balance {
    code: String,
    name: String,
    class: String,
    debit: i64,
    credit: i64,
    mtd: i64,
}

fn balances(db: &Connection, day: &str, ledger: Ledger) -> Result<Vec<Balance>> {
    let mut stmt = db.prepare(&format!(
        "SELECT a.code,a.name,a.class,coalesce(sum(l.debit_figure),0),
        coalesce(sum(l.credit_figure),0),coalesce(sum(CASE WHEN substr(l.day,1,7)=substr(?1,1,7) THEN l.amount ELSE 0 END),0)
        FROM accounts a LEFT JOIN {} l ON l.account=a.code AND l.day<=?1
        GROUP BY a.code ORDER BY a.code", ledger.figures()))?;
    Ok(stmt
        .query_map([day], |r| {
            Ok(Balance {
                code: r.get(0)?,
                name: r.get(1)?,
                class: r.get(2)?,
                debit: r.get(3)?,
                credit: r.get(4)?,
                mtd: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

fn cash_bridge(accounts: &[Balance]) -> String {
    let mut s = String::from("component\taccount\tJPY\n");
    let bank = accounts
        .iter()
        .find(|a| a.code == "1000")
        .expect("chart includes bank");
    let ending = i128::from(bank.debit) - i128::from(bank.credit);
    let opening = ending - i128::from(bank.mtd);
    let profit: i128 = accounts
        .iter()
        .filter(|a| matches!(a.class.as_str(), "revenue" | "expense"))
        .map(|a| -i128::from(a.mtd))
        .sum();
    writeln!(
        s,
        "opening\tBank at start of month\t{opening}\nprofit\tProfit for the month\t{profit}"
    )
    .unwrap();
    let mut explained = profit;
    for a in accounts.iter().filter(|a| {
        a.code != "1000" && matches!(a.class.as_str(), "asset" | "liability" | "equity")
    }) {
        let effect = -i128::from(a.mtd);
        writeln!(s, "balance change\t{}\t{effect}", a.name).unwrap();
        explained += effect;
    }
    writeln!(s,"change\tExplained bank movement\t{explained}\nclosing\tBank at key date\t{ending}\ncheck\tUnexplained\t{}",ending-opening-explained).unwrap();
    s
}

fn trial(accounts: &[Balance]) -> String {
    let mut s = String::from(
        "code\taccount\tdebit_turnover\tcredit_turnover\tdebit_balance\tcredit_balance\n",
    );
    let mut totals = [0_i128; 4];
    for a in accounts {
        let net = a.debit - a.credit;
        let amounts = [a.debit, a.credit, net.max(0), (-net).max(0)];
        write!(s, "{}\t{}", a.code, a.name).unwrap();
        for (i, n) in amounts.into_iter().enumerate() {
            write!(s, "\t{n}").unwrap();
            totals[i] += i128::from(n);
        }
        s.push('\n');
    }
    writeln!(
        s,
        "TOTAL\t\t{}\t{}\t{}\t{}",
        totals[0], totals[1], totals[2], totals[3]
    )
    .unwrap();
    s
}

fn income(accounts: &[Balance]) -> String {
    let mut s = String::from("class\taccount\tmonth_to_date_JPY\n");
    let mut profit = 0_i128;
    for a in accounts
        .iter()
        .filter(|a| matches!(a.class.as_str(), "revenue" | "expense"))
    {
        profit -= i128::from(a.mtd);
        writeln!(
            s,
            "{}\t{}\t{}",
            a.class,
            a.name,
            if a.class == "expense" { a.mtd } else { -a.mtd }
        )
        .unwrap();
    }
    writeln!(s, "result\tProfit for the month\t{profit}").unwrap();
    s
}

fn balance_sheet(accounts: &[Balance]) -> String {
    let mut s = String::from("class\taccount\tas_of_JPY\n");
    let (mut assets, mut claims, mut earnings) = (0_i128, 0_i128, 0_i128);
    for a in accounts {
        let net = i128::from(a.debit) - i128::from(a.credit);
        let display = match a.class.as_str() {
            "asset" => {
                assets += net;
                net
            }
            "liability" | "equity" => {
                claims -= net;
                -net
            }
            _ => {
                earnings -= net;
                continue;
            }
        };
        writeln!(s, "{}\t{}\t{display}", a.class, a.name).unwrap();
    }
    writeln!(s,"equity\tAccumulated earnings\t{earnings}\ntotal\tAssets\t{assets}\ntotal\tLiabilities and equity\t{}",claims+earnings).unwrap();
    s
}

fn journal_sql(ledger: Ledger) -> String {
    let storage = if ledger == Ledger::Management {
        ",l.ledger AS storage_ledger"
    } else {
        ""
    };
    format!("SELECT d.day,d.id,d.kind,l.ordinal,l.account,a.name,l.amount AS debit_minus_credit{storage}
       FROM documents d LEFT JOIN {} l ON l.doc=d.id LEFT JOIN accounts a ON a.code=l.account",ledger.lines())
}
const STOCK: &str = "SELECT m.sku,coalesce(sum(t.quantity),0) AS on_hand,m.unit_cost AS unit_JPY,
       coalesce(sum(t.quantity),0)*m.unit_cost AS carrying_JPY
       FROM materials m LEFT JOIN (movements t JOIN documents d ON d.id=t.doc AND d.day<=?1)
       ON m.sku=t.sku GROUP BY m.sku ORDER BY m.sku";
pub const PRODUCTION:&str="WITH progress AS (
 SELECT o.doc AS job,o.quantity AS planned,
 coalesce(sum(CASE x.step WHEN 'issue' THEN x.quantity ELSE 0 END),0) AS issued,
 coalesce(sum(CASE x.step WHEN 'labor' THEN x.quantity ELSE 0 END),0) AS worked,
 coalesce(sum(CASE x.step WHEN 'finish' THEN x.quantity ELSE 0 END),0) AS finished,
 coalesce(sum(lc.actual),0) AS wages
 FROM orders o JOIN documents od ON od.id=o.doc
 LEFT JOIN (operations x JOIN documents xd ON xd.id=x.doc AND xd.day<=?1) ON x.job=o.doc
 LEFT JOIN labor_charges lc ON lc.doc=x.doc
 WHERE od.day<=?1 GROUP BY o.doc),
 cost AS (SELECT sum(b.quantity*m.unit_cost) AS parts,(SELECT unit_cost FROM materials WHERE sku='BIKE') AS bike
 FROM bom b JOIN materials m ON m.sku=b.part WHERE b.product='BIKE')
 SELECT job,planned,issued,worked,finished,issued*parts+wages-finished*bike
 -coalesce((SELECT sum(z.variance) FROM wip_adjustments z JOIN documents zd ON zd.id=z.doc
   WHERE z.job=progress.job AND zd.day<=?1),0)
 -coalesce((SELECT s.variance FROM order_settlements s JOIN documents sd ON sd.id=s.doc
   WHERE s.job=progress.job AND sd.day<=?1),0) AS wip_JPY
 FROM progress,cost ORDER BY job";
pub use crate::procurement::GRIR;

fn audit(db: &Connection, day: &str) -> Result<String> {
    let mut s = String::from("control\tgeneral_ledger_JPY\tindependent_detail_JPY\n");
    let detail = [
        (
            "1150",
            "Supplier down payments",
            format!(
                "SELECT coalesce(sum(available_JPY),0) FROM ({})",
                crate::advances::LOTS
            ),
        ),
        (
            "2300",
            "Accrued expenses",
            format!(
                "SELECT -coalesce(sum(carrying_JPY),0) FROM ({})",
                crate::year_end::REGISTER
            ),
        ),
        (
            "1400",
            "Deductible input tax",
            format!(
                "SELECT coalesce(sum(tax_JPY),0) FROM ({}) WHERE side='input'",
                crate::taxes::REGISTER
            ),
        ),
        (
            "2200",
            "Output tax",
            format!(
                "SELECT -coalesce(sum(tax_JPY),0) FROM ({}) WHERE side='output'",
                crate::taxes::REGISTER
            ),
        ),
        (
            "1300",
            "Equipment at cost",
            format!(
                "SELECT coalesce(sum(cost),0) FROM ({}) WHERE status='active'",
                crate::assets::REGISTER
            ),
        ),
        (
            "1310",
            "Accumulated depreciation",
            format!(
                "SELECT -coalesce(sum(accumulated),0) FROM ({}) WHERE status='active'",
                crate::assets::REGISTER
            ),
        ),
        (
            "1110",
            "Receivables valuation adjustment",
            format!(
                "SELECT coalesce(sum(adjustment_JPY),0) FROM ({})",
                crate::fx::EXPOSURE
            ),
        ),
        (
            "1100",
            "Trade receivables",
            format!("SELECT coalesce(sum(amount),0) FROM ({OPEN}) WHERE account='1100'"),
        ),
        (
            "2000",
            "Trade payables",
            format!("SELECT coalesce(sum(amount),0) FROM ({OPEN}) WHERE account='2000'"),
        ),
        (
            "2100",
            "GR/IR",
            format!("SELECT -coalesce(sum(pending_invoice_JPY),0) FROM ({GRIR})"),
        ),
        (
            "1200",
            "Raw materials",
            format!("SELECT coalesce(sum(carrying_JPY),0) FROM ({STOCK}) WHERE sku<>'BIKE'"),
        ),
        (
            "1210",
            "Work in process",
            format!("SELECT coalesce(sum(wip_JPY),0) FROM ({PRODUCTION})"),
        ),
        (
            "1220",
            "Finished goods",
            format!("SELECT coalesce(sum(carrying_JPY),0) FROM ({STOCK}) WHERE sku='BIKE'"),
        ),
    ];
    for (code, name, sql) in detail {
        let gl:i64=db.query_row("SELECT coalesce(sum(l.amount),0) FROM lines l JOIN documents d ON d.id=l.doc WHERE d.day<=?1 AND l.account=?2",[day,code],|r|r.get(0))?;
        let total: i64 = db.query_row(&sql, [day], |r| r.get(0))?;
        ensure!(
            gl == total,
            "{name}: ledger {gl} differs from detail {total}"
        );
        writeln!(s, "{name}\t{gl}\t{total}")?;
    }
    Ok(s)
}

pub fn run_in(db: &Connection, day: &str, name: &str, ledger: Ledger) -> Result<String> {
    match name {
        "fsv" | "fsv-map" => crate::statement::render(
            db,
            day,
            ledger,
            crate::statement::INDUSTRIAL,
            name == "fsv-map",
        ),
        "fiscal" | "carryforward" => {
            crate::year_end::fiscal(db, day, name == "carryforward", ledger)
        }
        "advances" => table(db,crate::advances::LOTS,[day]),
        "advance-requests" => table(db,crate::advances::REQUESTS,[day]),
        "gl-items" => crate::gl_items::items(db,day,ledger,None,"ALL",None,None),
        "gl-clear-proposal" => crate::gl_items::proposals(db,day),
        "posting-figures" => table(db, &format!("SELECT day,doc,kind,ordinal,account,
            debit_figure AS debit_JPY,credit_figure AS journal_credit_JPY,amount AS debit_minus_credit,
            ledger AS storage_ledger FROM {} WHERE day<=?1 ORDER BY seq,ordinal", ledger.figures()), [day]),
        "trial" => Ok(trial(&balances(db, day, ledger)?)),
        "income" => Ok(income(&balances(db, day, ledger)?)),
        "balance" => Ok(balance_sheet(&balances(db, day, ledger)?)),
        "cash-bridge" => Ok(cash_bridge(&balances(db, day, ledger)?)),
        "journal" if ledger == Ledger::Management => table(
            db,
            &format!(
                "{} WHERE d.day<=?1 ORDER BY d.seq,l.ordinal",
                journal_sql(Ledger::Management)
            ),
            [day],
        ),
        _ if ledger == Ledger::Base => operating_report(db, day, name),
        _ => anyhow::bail!("choose a financial statement or journal for ledger MG"),
    }
}

pub fn run(db: &Connection, day: &str, name: &str) -> Result<String> {
    run_in(db, day, name, Ledger::Base)
}

fn operating_report(db: &Connection, day: &str, name: &str) -> Result<String> {
    match name {
        "ledger-bridge" => table(db,"WITH amounts AS (SELECT l.account,
         sum(CASE WHEN l.ledger='0L' THEN l.amount ELSE 0 END) AS base,
         sum(CASE WHEN l.ledger='MG' THEN l.amount ELSE 0 END) AS delta
         FROM ledger_lines l JOIN documents d ON d.id=l.doc WHERE d.day<=?1 GROUP BY l.account)
         SELECT a.code,a.name AS account,coalesce(m.base,0) AS base_signed_JPY,
         coalesce(m.delta,0) AS adjustment_JPY,coalesce(m.base+m.delta,0) AS management_signed_JPY
         FROM accounts a LEFT JOIN amounts m ON m.account=a.code ORDER BY a.code",[day]),
        "pool-interest" => table(db,crate::pool_interest::REGISTER,[day]),
        "pool-rates" => table(db,crate::pool_interest::RATES,[day]),
        "pool-loans" => table(db, &format!("SELECT * FROM ({}) ORDER BY loan", crate::pooling::LOANS),[day]),
        "accruals" => table(db,crate::year_end::REGISTER,[day]),
        "posting-periods" => table(db,
            "SELECT last_day AS closed_through,lag(last_day) OVER (ORDER BY last_day) AS previously_closed_through,
             closing_doc AS doc FROM periods WHERE last_day<=?1 ORDER BY last_day DESC",[day]),
        "journal-verification" => table(db,crate::verification::HISTORY,[day]),
        "partner-items" => table(db, include_str!("partner_items.sql"), [day]),
        "open" => table(
            db,
            &format!("SELECT * FROM ({OPEN}) ORDER BY account,party,doc"),
            [day],
        ),
        "cash-matches" => table(
            db, &format!("WITH open_items AS ({OPEN}) {}", include_str!("cash_matches.sql")), [day]
        ),
        "stock" => table(db, STOCK, [day]),
        "orders" => table(db, PRODUCTION, [day]),
        "aging" => table(db,&format!("SELECT o.account,o.party,o.doc,m.origin,m.due,
          CASE WHEN m.due IS NULL THEN NULL ELSE max(0,CAST(julianday(?1)-julianday(m.due) AS INTEGER)) END AS days_overdue,
          o.amount AS signed_open_JPY FROM ({OPEN}) o LEFT JOIN maturities m ON o.doc=m.doc
          ORDER BY o.account,o.party,m.due NULLS LAST,o.doc"),[day]),
        "paylist" => table(db,&format!("SELECT * FROM ({}) ORDER BY due,doc",crate::payments::paylist()),[day]),
        "center-actuals" | "center-lines" | "distribution" => crate::centers::report(db,day,name),
        "payment-history" => crate::payments::history(db,day),
        "payment-evidence" => crate::payments::evidence(db,day),
        "dunning" => crate::dunning::current(db,day),
        "dunning-history" => crate::dunning::history(db,day),
        "bank-monitor" => table(db,&crate::bank::monitor(),[day]),
        "bank-files" => crate::bank_file::register(db,day),
        "bank-evidence" => table(db,&format!("SELECT * FROM ({}) ORDER BY (match_id='') DESC,posting_date DESC,side,doc", crate::bank::evidence()),[day]),
        "bank" => table(db,&crate::bank::unmatched(),[day]),
        "fx" => table(db,crate::fx::EXPOSURE,[day]),
        "assets" => table(db,crate::assets::REGISTER,[day]),
        "costing" => {
            let mut s = String::from("job\tissued\tworked\tfinished\tactual_wages\tposted_WIP\tvalued_WIP\tvariance_to_post\n");
            for r in crate::factory::cost_reviews(db,day)? {
                writeln!(s,"{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",r.job,r.issued,r.worked,r.finished,r.wages,r.book,r.target,r.difference())?;
            }
            Ok(s)
        }
        "close-review" => crate::closing::review(db,day),
        "tax" => table(db,&format!("SELECT * FROM ({}) ORDER BY day,doc", crate::taxes::REGISTER),[day]),
        "tax-summary" => table(db,&format!("SELECT code,side,sum(net_JPY) AS net_JPY,sum(tax_JPY) AS tax_JPY,
            sum(gross_JPY) AS gross_JPY FROM ({}) WHERE substr(day,1,7)=substr(?1,1,7) GROUP BY code,side ORDER BY code",crate::taxes::REGISTER),[day]),
        "terms" => table(db,&format!("SELECT o.party,o.doc,t.baseline,b.last_day,b.basis_points,m.due
           FROM ({OPEN}) o JOIN discount_terms t ON t.invoice=o.doc JOIN documents td ON td.id=t.doc AND td.day<=?1
           JOIN discount_tiers b ON b.terms=t.doc JOIN maturities m ON m.doc=o.doc ORDER BY o.party,o.doc,b.last_day"),[day]),
        "purchases" => table(db,crate::procurement::HISTORY,[day]),
        "purchase-history" => crate::procurement::purchase_history(db,day,None),
        "invoice-check" => table(db,crate::procurement::CHECKS,[day]),
        "grir-position" => table(db,crate::grir::POSITIONS,[day]),
        "grir-maintenance" => table(db,crate::grir::HISTORY,[day]),
        "grir" => table(db, GRIR, [day]),
        "journal" => table(
            db,
            &format!("{} WHERE d.day<=?1 AND NOT EXISTS(SELECT 1 FROM extension_documents e WHERE e.doc=d.id) ORDER BY d.seq,l.ordinal",journal_sql(Ledger::Base)),
            [day],
        ),
        "audit" => audit(db, day),
        "all" => {
            let mut s = String::new();
            for name in [
                "trial", "income", "balance", "open", "stock", "orders", "grir", "audit",
            ] {
                writeln!(s, "[{name}] {day} JPY\n{}", run(db, day, name)?)?;
            }
            Ok(s)
        }
        _ => anyhow::bail!("unknown report: {name}"),
    }
}

pub(crate) fn require_account(db: &Connection, code: &str) -> Result<()> {
    let exists: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM accounts WHERE code=?1)",
        [code],
        |r| r.get(0),
    )?;
    ensure!(exists, "unknown account: {code}");
    Ok(())
}

pub fn account(db: &Connection, day: &str, code: &str, ledger: Ledger) -> Result<String> {
    require_account(db, code)?;
    let journal = journal_sql(ledger);
    table(
        db,
        &format!("{journal} WHERE d.day<=?1 AND l.account=?2 ORDER BY d.seq,l.ordinal"),
        [day, code],
    )
}

pub fn account_period_items(
    db: &Connection,
    day: &str,
    code: &str,
    ledger: Ledger,
    period: &str,
) -> Result<String> {
    crate::store::date(day)?;
    require_account(db, code)?;
    let first = format!("{period}-01");
    crate::store::date(&first)?;
    ensure!(
        period.starts_with(&day[..4]) && first.as_str() <= day,
        "choose a period in the selected fiscal year through {day}"
    );
    table(
        db,
        &format!(
            "SELECT day,doc,kind,ordinal,account,debit_figure AS debit_JPY,
         credit_figure AS journal_credit_JPY,ledger AS storage_ledger
         FROM {} WHERE account=?1 AND substr(day,1,7)=?2 AND day<=?3 ORDER BY seq,ordinal",
            ledger.figures()
        ),
        [code, period, day],
    )
}

pub fn posting_entries(db: &Connection, id: &str) -> Result<String> {
    let extension: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM extension_documents WHERE doc=?1)",
        [id],
        |r| r.get(0),
    )?;
    let journal = journal_sql(if extension {
        Ledger::Management
    } else {
        Ledger::Base
    });
    table(
        db,
        &format!(
            "{journal} WHERE d.id IN (SELECT payment FROM payment_run_entries WHERE run=?1)
        OR (d.id=?1 AND NOT EXISTS(SELECT 1 FROM payment_run_entries WHERE run=?1))
        ORDER BY d.seq,l.ordinal"
        ),
        [id],
    )
}

pub fn trace_tables(db: &Connection, id: &str, day: &str) -> Result<Vec<String>> {
    let exists: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM documents WHERE id=?1 AND day<=?2)",
        [id, day],
        |r| r.get(0),
    )?;
    ensure!(exists, "unknown document at {day}: {id}");
    let mut sections = vec![
        table(
            db,
            "SELECT day,id,kind,arguments FROM documents WHERE id=?1",
            [id],
        )?,
        posting_entries(db, id)?,
    ];
    for (left, right) in [("doc", "source"), ("source", "doc")] {
        sections.push(table(db, &format!("WITH RECURSIVE related(id) AS (
          SELECT l.{right} FROM links l JOIN documents d ON d.id=l.{right} WHERE l.{left}=?1 AND d.day<=?2 UNION
          SELECT l.{right} FROM links l JOIN related r ON r.id=l.{left} JOIN documents d ON d.id=l.{right} WHERE d.day<=?2)
          SELECT d.day,d.id,d.kind,d.arguments FROM related r JOIN documents d ON d.id=r.id ORDER BY d.seq"), [id, day])?);
    }
    sections.push(crate::centers::detail(db, id)?);
    Ok(sections)
}

pub fn trace(db: &Connection, id: &str, day: &str) -> Result<String> {
    let s = trace_tables(db, id, day)?;
    let extra = if s[4].lines().count() > 1 {
        format!("[cost centers]\n{}", s[4])
    } else {
        String::new()
    };
    Ok(format!(
        "{}{}[source documents]\n{}[subsequent documents]\n{}{extra}",
        s[0], s[1], s[2], s[3]
    ))
}
