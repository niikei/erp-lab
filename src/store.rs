use anyhow::{Context, Result, bail, ensure};
use chrono::{Datelike, NaiveDate};
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};
use std::{path::Path, time::Duration};

use crate::{factory, finance};

pub(crate) const APP_ID: i64 = 1163022412;

pub(crate) const SCHEMA_VERSION: i64 = 29;

pub(crate) const UPGRADES: [&str; (SCHEMA_VERSION - 1) as usize] = [
    include_str!("terms.sql"),
    include_str!("turnover.sql"),
    include_str!("operations.sql"),
    include_str!("costing.sql"),
    include_str!("fx.sql"),
    include_str!("assets.sql"),
    include_str!("wip.sql"),
    include_str!("credit_terms.sql"),
    include_str!("taxes.sql"),
    include_str!("purchases.sql"),
    include_str!("year_end.sql"),
    include_str!("extension.sql"),
    include_str!("dunning.sql"),
    include_str!("payment_runs.sql"),
    include_str!("bank_files.sql"),
    include_str!("centers.sql"),
    include_str!("negative_postings.sql"),
    include_str!("advances.sql"),
    include_str!("pooling.sql"),
    include_str!("company.sql"),
    include_str!("bank_transaction_refs.sql"),
    include_str!("journal_verification.sql"),
    include_str!("pool_interest.sql"),
    include_str!("grir.sql"),
    include_str!("gl_clearing.sql"),
    include_str!("transfer_payments.sql"),
    include_str!("closing_available.sql"),
    include_str!("cash_reconciliation.sql"),
];

pub fn database(path: &Path, initialize: bool, readonly: bool) -> Result<Connection> {
    let flags = if initialize {
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE
    } else if readonly {
        OpenFlags::SQLITE_OPEN_READ_ONLY
    } else {
        OpenFlags::SQLITE_OPEN_READ_WRITE
    };
    let db = Connection::open_with_flags(path, flags)
        .with_context(|| format!("open {}", path.display()))?;
    configure(db, initialize)
}

pub(crate) fn configure(mut db: Connection, initialize: bool) -> Result<Connection> {
    db.busy_timeout(Duration::from_secs(10))?;
    db.execute_batch("PRAGMA foreign_keys=ON")?;
    if initialize {
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let objects: i64 = tx.query_row("SELECT count(*) FROM sqlite_schema", [], |r| r.get(0))?;
        if objects == 0 {
            tx.execute_batch(include_str!("schema.sql"))?;
        }
        let app: i64 = tx.pragma_query_value(None, "application_id", |r| r.get(0))?;
        let version: i64 = tx.pragma_query_value(None, "user_version", |r| r.get(0))?;
        ensure!(app == APP_ID, "expected an ERP Lab database");
        ensure!(
            (1..=SCHEMA_VERSION).contains(&version),
            "unsupported ERP Lab schema {version}"
        );
        for upgrade in UPGRADES.iter().skip((version - 1) as usize) {
            tx.execute_batch(upgrade)?;
        }
        verify_schema(&tx)?;
        tx.commit()?;
    } else {
        verify_schema(&db)?;
    }
    Ok(db)
}

fn verify_schema(db: &Connection) -> Result<()> {
    let app: i64 = db.pragma_query_value(None, "application_id", |r| r.get(0))?;
    let version: i64 = db.pragma_query_value(None, "user_version", |r| r.get(0))?;
    ensure!(
        app == APP_ID && version == SCHEMA_VERSION,
        "expected ERP Lab schema v{SCHEMA_VERSION}; run erp init DB to create or migrate a ledger"
    );
    Ok(())
}

pub fn company(db: &Connection) -> Result<String> {
    Ok(
        db.query_row("SELECT code FROM company WHERE singleton=1", [], |r| {
            r.get(0)
        })?,
    )
}

pub fn initialize_company(db: &Connection, code: &str) -> Result<()> {
    ensure!(db.execute("UPDATE company SET code=?1 WHERE singleton=1 AND (code=?1 OR NOT EXISTS(SELECT 1 FROM documents))", [code])? == 1,
        "company code cannot change on a posted ledger");
    Ok(())
}

pub fn date(value: &str) -> Result<NaiveDate> {
    let day = NaiveDate::parse_from_str(value, "%Y-%m-%d").context("expected YYYY-MM-DD")?;
    ensure!(
        (1..=9999).contains(&day.year()) && day.to_string() == value,
        "expected YYYY-MM-DD"
    );
    Ok(day)
}

pub fn number(value: &str) -> Result<i64> {
    let n: i64 = value.parse().context("expected a positive integer")?;
    // Keep products, differences and two-sided totals within SQLite INTEGER.
    ensure!(
        (1..=1_000_000_000).contains(&n),
        "quantity or amount must be 1..1000000000"
    );
    Ok(n)
}

pub fn key(value: &str) -> Result<()> {
    ensure!(
        !value.is_empty()
            && value.len() <= 64
            && value
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c)),
        "invalid identifier {value:?} (use letters, digits, dot, underscore or hyphen)"
    );
    Ok(())
}

pub struct Posting<'a> {
    pub db: &'a Connection,
    pub id: &'a str,
    pub day: &'a str,
}

/// First recorded month-end close which covered this posting date by the end
/// of the key date. A later close may cover a month with no separate close.
pub(crate) fn covering_close(
    db: &Connection,
    posting_day: &str,
    as_of: &str,
) -> Result<Option<(String, String)>> {
    Ok(db
        .query_row(
            "SELECT last_day,closing_doc FROM periods WHERE last_day>=?1 AND last_day<=?2
         ORDER BY last_day LIMIT 1",
            [posting_day, as_of],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?)
}

impl Posting<'_> {
    pub(crate) fn check_balance(&self) -> Result<()> {
        let net: i64 = self.db.query_row(
            "SELECT coalesce(sum(amount),0) FROM ledger_lines WHERE doc=?1",
            [self.id],
            |r| r.get(0),
        )?;
        ensure!(net == 0, "unbalanced posting");
        Ok(())
    }

    pub fn line(&self, account: &str, amount: i64) -> Result<()> {
        if amount != 0 {
            self.db.execute(
                "INSERT INTO lines SELECT ?1, count(*)+1, ?2, ?3 FROM lines WHERE doc=?1",
                params![self.id, account, amount],
            )?;
        }
        Ok(())
    }

    pub fn pair(&self, debit: &str, credit: &str, value: i64) -> Result<()> {
        self.line(debit, value)?;
        self.line(credit, -value)
    }

    pub fn link(&self, source: &str) -> Result<()> {
        self.db
            .execute("INSERT INTO links VALUES (?1,?2)", params![self.id, source])?;
        Ok(())
    }
}

pub fn replay(db: &mut Connection, input: &str, file: &str) -> Result<(usize, usize)> {
    let (mut posted, mut replayed) = (0, 0);
    for (i, line) in input.lines().enumerate() {
        let row: Vec<_> = line
            .split('#')
            .next()
            .unwrap_or("")
            .split_whitespace()
            .collect();
        if row.is_empty() {
            continue;
        }
        match post(db, &row)
            .with_context(|| format!("{file} line {} ({})", i + 1, row.join(" ")))?
        {
            true => posted += 1,
            false => replayed += 1,
        }
    }
    Ok((posted, replayed))
}

pub fn post(db: &mut Connection, tokens: &[&str]) -> Result<bool> {
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let posted = apply(&tx, tokens)?;
    tx.commit()?;
    Ok(posted)
}

pub struct Simulation {
    pub existing: bool,
    pub entries: String,
    pub movements: String,
    pub clearing: String,
    pub controls: String,
    pub dunning: String,
    pub payments: String,
    pub centers: String,
    pub advances: String,
}

pub fn simulate(db: &mut Connection, tokens: &[&str]) -> Result<Simulation> {
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let existing = !apply(&tx, tokens)?;
    let id = tokens[1];
    let reviewed_journal: Option<String> = if tokens[2] == "verify-approve" {
        tx.query_row(
            "SELECT journal FROM verification_decisions WHERE doc=?1",
            [id],
            |r| r.get(0),
        )?
    } else {
        None
    };
    let entries = crate::report::posting_entries(&tx, reviewed_journal.as_deref().unwrap_or(id))?;
    let movements = crate::report::table(
        &tx,
        "SELECT sku,quantity FROM movements WHERE doc=?1 ORDER BY sku",
        [id],
    )?;
    let clearing = crate::report::table(
        &tx,
        "SELECT item FROM cleared_items WHERE clearing=?1 OR clearing IN
        (SELECT payment FROM payment_run_entries WHERE run=?1)
        UNION ALL SELECT item || char(35) || ordinal FROM gl_cleared_lines WHERE clearing=?1 OR clearing IN
        (SELECT clearing FROM gl_clearing_resets WHERE doc=?1) ORDER BY item",
        [id],
    )?;
    let controls = crate::report::table(
        &tx,
        "SELECT item,blocked,reason FROM payment_controls WHERE doc=?1",
        [id],
    )?;
    let dunning = crate::dunning::preview(&tx, id)?;
    let payments = crate::payments::preview(&tx, id)?;
    let centers = crate::centers::detail(&tx, reviewed_journal.as_deref().unwrap_or(id))?;
    let advances = crate::advances::preview(&tx, tokens[0], id, tokens[2])?;
    tx.rollback()?;
    Ok(Simulation {
        existing,
        entries,
        movements,
        clearing,
        controls,
        dunning,
        payments,
        centers,
        advances,
    })
}

pub(crate) fn apply(tx: &rusqlite::Transaction<'_>, tokens: &[&str]) -> Result<bool> {
    let [day, id, kind, args @ ..] = tokens else {
        bail!("expected DATE ID ACTION [arguments...]")
    };
    let parsed_day = date(day)?;
    key(id)?;
    for arg in args {
        key(arg)?;
    }
    let arguments = args.join(" ");
    let prior: Option<(String, String, String)> = tx
        .query_row(
            "SELECT day,kind,arguments FROM documents WHERE id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    if let Some((d, k, a)) = prior {
        ensure!(
            d == *day && k == *kind && a == arguments,
            "document ID {id} already has different content"
        );
        return Ok(false);
    }
    let allowed: bool = tx.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM periods WHERE last_day>=?1)
        AND NOT EXISTS(SELECT 1 FROM documents WHERE day>?1)",
        [day],
        |r| r.get(0),
    )?;
    ensure!(allowed, "closed period or posting precedes latest event");
    tx.execute(
        "INSERT INTO documents(id,day,kind,arguments) VALUES (?1,?2,?3,?4)",
        params![id, day, kind, arguments],
    )?;
    let p = Posting { db: tx, id, day };
    match *kind {
        "capital" | "expense" | "cash" | "clear" | "residual" | "reset" | "reverse"
        | "negative-reverse" => finance::apply(&p, kind, args)?,
        "journal" | "ar-invoice" | "ap-invoice" | "block" | "release" => {
            crate::practice::apply(&p, kind, args)?
        }
        "pool-rate" | "pool-interest" | "pool-interest-pay" | "pool-interest-receive" => {
            crate::pool_interest::apply(&p, kind, args)?
        }
        "transfer-debit" => crate::pooling::record_bank_debit(&p, args)?,
        "flow-match" | "flow-unmatch" => crate::cash_position::apply(&p, kind, args)?,
        "pool-lend" | "pool-borrow" | "pool-repay" | "pool-collect" => {
            crate::pooling::apply(&p, kind, args)?
        }
        "advance-request" | "advance-pay" | "advance-direct" | "advance-apply"
        | "advance-refund" => crate::advances::apply(&p, kind, args)?,
        "distribute" => crate::centers::distribute(&p, args)?,
        "bank-statement" => crate::bank_file::post_statement(tx, &p, args)?,
        "pay-propose" | "pay-run" => crate::payments::apply(tx, &p, kind, args)?,
        "adjust" | "reverse-adjust" => crate::ledger::apply(&p, kind, args)?,
        "dun-block" | "dun-release" | "dun-propose" | "dun-notice" => {
            crate::dunning::apply(&p, kind, args)?
        }
        "accrue" | "reverse-accrual" | "match-accrual" => crate::year_end::apply(&p, kind, args)?,
        "gl-clear" | "gl-reset" => crate::gl_items::apply(&p, kind, args)?,
        "grir-confirm" | "grir-maintain" | "grir-cancel" => crate::grir::apply(&p, kind, args)?,
        "po" | "receive" | "bill" | "bill-part" => crate::procurement::apply(&p, kind, args)?,
        "bank-line" | "reconcile" | "unmatch" => crate::bank::apply(&p, kind, args)?,
        "fx-invoice" | "fx-value" | "fx-receipt" => crate::fx::apply(&p, kind, args)?,
        "acquire" | "depreciate" | "dispose" => crate::assets::apply(&p, kind, args)?,
        "credit-note" | "terms" | "pay" | "discount-pay" | "discount-receive" => {
            crate::discounts::apply(&p, kind, args)?
        }
        "verify-submit" | "verify-resubmit" | "verify-reject" | "verify-approve" => {
            crate::verification::apply(&p, kind, args)?
        }
        "close" => {
            ensure!(
                args.is_empty()
                    && parsed_day
                        .succ_opt()
                        .is_some_and(|next| next.month() != parsed_day.month()),
                "close requires the last calendar day and no arguments"
            );
            for review in factory::cost_reviews(tx, day)? {
                ensure!(
                    review.difference() == 0,
                    "order {} has unallocated variance {}; use {} before close",
                    review.job,
                    review.difference(),
                    if review.finished == review.planned {
                        "settle-order"
                    } else {
                        "wip-value"
                    }
                );
            }
            tx.execute("INSERT INTO periods VALUES (?1,?2)", params![day, id])?;
        }
        _ => factory::apply(&p, kind, args)?,
    }
    p.check_balance()?;
    Ok(true)
}
