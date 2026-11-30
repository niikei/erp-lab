mod assets;
mod bank;
mod bank_file;
mod centers;
mod closing;
mod cutover;
mod discounts;
mod dunning;
mod factory;
mod finance;
mod fx;
mod ledger;
mod payments;
mod practice;
mod procurement;
mod report;
mod statement;
mod store;
mod taxes;
mod web;
mod year_end;
use anyhow::{Context, Result, bail};
use std::{env, fs, path::Path, process::ExitCode};

const HELP: &str = r#"ERP Lab · L001 · JPY
erp init DB
erp run DB FILE                         replay whitespace-delimited events (# comments)
erp simulate DB DATE ID ACTION [ARGS...]  preview a posting and its accounting effects
erp post DB DATE ID ACTION [ARGS...]    post one event
erp report DB AS_OF [all|trial|fsv|fsv-map|ledger-bridge|fiscal|carryforward|accruals|balance|income|cash-bridge|open|aging|dunning|dunning-history|terms|paylist|payment-history|bank|bank-files|fx|assets|stock|orders|costing|center-actuals|center-lines|distribution|purchases|invoice-check|grir|tax|tax-summary|close-review|journal|audit] [0L|MG]
erp account DB AS_OF CODE [0L|MG]               drill from an account to its journal
erp bank-file DB IMPORT_DATE FILE.xml preview|post   reconcile and import booked bank entries
erp cutover-export DB AS_OF                 export G/L balances and open-item evidence as JSON
erp statement DB AS_OF VERSION.json [summary|map] [0L|MG]   apply a financial statement version
erp serve DB [PORT]                     open local browser workbench (default 8765)
erp trace DB DOCUMENT_ID [AS_OF]                sources, entries and subsequent documents

Event arguments (JPY per unit, whole quantities, dates YYYY-MM-DD)
  capital AMOUNT                   expense AMOUNT
  po VENDOR KIT|WHEEL QTY [UNIT_JPY [UPPER_TOL_BPS]]     receive PO QTY
  bill RECEIPT AMOUNT [DUE] [I75|I0 NET|GROSS]    pay BILL [CREDIT_NOTE...]
  bill-part RECEIPT QTY AMOUNT [DUE] [I75|I0 NET|GROSS]
  order QTY                        issue ORDER QTY
  labor ORDER QTY [ACTUAL_JPY]     finish ORDER QTY
  wip-value ORDER                  settle-order ORDER
  ship CUSTOMER QTY                invoice SHIPMENT UNIT_PRICE [DUE]
  cash CUSTOMER AMOUNT [INVOICE]   clear INVOICE PAYMENT [PAYMENT...]
  residual INVOICE PAYMENT [PAYMENT...]    reset CLEARING
  ar-invoice CUSTOMER REF DOC_DATE DUE AMOUNT [O75|O0 NET|GROSS]
  ap-invoice VENDOR REF DOC_DATE DUE AMOUNT [I75|I0 NET|GROSS]
  journal REF DOC_DATE ACCOUNT D|C AMOUNT [ACCOUNT D|C AMOUNT...]
    for expense account assignments use 5100.UTIL, 5100.ASSY, 5100.FINISH or 5100.PACK
  distribute SOURCE LINE RECEIVER WEIGHT RECEIVER WEIGHT [RECEIVER WEIGHT...]
  credit-note INVOICE REF DOC_DATE AMOUNT
  terms INVOICE BASELINE DAYS BPS [DAYS BPS]
  discount-pay BILL ACTUAL_CASH [CREDIT_NOTE...]
  discount-receive INVOICE ACTUAL_CASH [CREDIT_NOTE...]
  fx-invoice CUSTOMER REF DOC_DATE DUE USD_CENTS JPY_PER_USD
  fx-value INVOICE JPY_PER_USD     fx-receipt INVOICE JPY_PER_USD
  acquire TAG VENDOR REF DOC_DATE DUE COST SALVAGE LIFE_MONTHS START_YYYY-MM
  depreciate TAG                   dispose TAG PROCEEDS
  pay-propose SUPPLIER NEXT_RUN_DATE     pay-run PROPOSAL
  block BILL REASON                release BILL REASON
  dun-block INVOICE REASON         dun-release INVOICE REASON
  dun-propose CUSTOMER             dun-notice PROPOSAL
  adjust MG SOURCE REF DOC_DATE ACCOUNT D|C AMOUNT [ACCOUNT D|C AMOUNT...]
  reverse-adjust MG_DOCUMENT
  accrue VENDOR SERVICE_REF AMOUNT PLANNED_REVERSAL
  reverse-accrual ACCRUAL [ACCRUAL...]     match-accrual ACCRUAL SUPPLIER_INVOICE
  bank-line REFERENCE IN|OUT AMOUNT
  reconcile STATEMENT DOCUMENT [DOCUMENT...]   unmatch MATCH
  reverse CASH_OR_EXPENSE_OR_CAPITAL_OR_JOURNAL_OR_DISTRIBUTION  close
"#;

fn run(args: &[&str]) -> Result<()> {
    match args {
        [] | ["help" | "--help" | "-h"] => print!("{HELP}"),
        ["serve", path, rest @ ..] if rest.len() <= 1 => {
            web::serve(Path::new(path), rest.first().unwrap_or(&"8765").parse()?)?;
        }
        ["bank-file", path, day, file, mode @ ("preview" | "post")] => {
            let xml = fs::read_to_string(file)?;
            let mut db = store::database(Path::new(path), false, false)?;
            let result = bank_file::import(&mut db, day, &xml, *mode == "post")?;
            println!("{}", result.summary);
            print!("{}", result.detail);
        }
        ["cutover-export", path, day] => {
            let mut db = store::database(Path::new(path), false, true)?;
            println!("{}", cutover::extract(&mut db, day)?);
        }
        ["init", path] => {
            store::database(Path::new(path), true, false)?;
            println!("ready {path}");
        }
        ["run", path, file] => {
            let input = fs::read_to_string(file)?;
            let mut db = store::database(Path::new(path), false, false)?;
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
                match store::post(&mut db, &row)
                    .with_context(|| format!("{file} line {} ({})", i + 1, row.join(" ")))?
                {
                    true => posted += 1,
                    false => replayed += 1,
                }
            }
            println!("posted {posted}, already posted {replayed}");
        }
        ["simulate", path, tokens @ ..] => {
            let mut db = store::database(Path::new(path), false, false)?;
            let preview = store::simulate(&mut db, tokens)?;
            println!(
                "{}",
                if preview.existing {
                    "already posted"
                } else {
                    "simulation"
                }
            );
            for (label, table) in [
                ("journal", preview.entries),
                ("cost centers", preview.centers),
                ("movements", preview.movements),
                ("cleared items", preview.clearing),
                ("payment controls", preview.controls),
                ("payment proposal", preview.payments),
                ("dunning", preview.dunning),
            ] {
                if table.lines().count() > 1 {
                    print!("[{label}]\n{table}");
                }
            }
        }
        ["post", path, tokens @ ..] => {
            let mut db = store::database(Path::new(path), false, false)?;
            println!(
                "{}",
                if store::post(&mut db, tokens)? {
                    "posted"
                } else {
                    "already posted"
                }
            );
        }
        [
            action @ ("report" | "trace" | "account" | "statement"),
            path,
            args @ ..,
        ] => {
            let mut db = store::database(Path::new(path), false, true)?;
            let snapshot = db.transaction()?;
            let text = match (*action, args) {
                ("statement", [day, layout, rest @ ..]) if rest.len() <= 2 => {
                    store::date(day)?;
                    let map = match rest.first().copied().unwrap_or("summary") {
                        "summary" => false,
                        "map" => true,
                        _ => bail!("choose summary or map"),
                    };
                    statement::render(
                        &snapshot,
                        day,
                        ledger::Ledger::parse(rest.get(1).unwrap_or(&"0L"))?,
                        &fs::read_to_string(layout)?,
                        map,
                    )?
                }
                ("report", [day, rest @ ..]) if rest.len() <= 2 => {
                    store::date(day)?;
                    let ledger = ledger::Ledger::parse(rest.get(1).unwrap_or(&"0L"))?;
                    report::run_in(&snapshot, day, rest.first().unwrap_or(&"all"), ledger)?
                }
                ("account", [day, code, rest @ ..]) if rest.len() <= 1 => {
                    store::date(day)?;
                    report::account(
                        &snapshot,
                        day,
                        code,
                        ledger::Ledger::parse(rest.first().unwrap_or(&"0L"))?,
                    )?
                }
                ("trace", [id, rest @ ..]) if rest.len() <= 1 => {
                    let day = *rest.first().unwrap_or(&"9999-12-31");
                    store::date(day)?;
                    report::trace(&snapshot, id, day)?
                }
                _ => bail!("invalid arguments\n{HELP}"),
            };
            print!("{text}");
        }
        _ => bail!("invalid arguments\n{HELP}"),
    }
    Ok(())
}

fn main() -> ExitCode {
    let args: Vec<_> = env::args().skip(1).collect();
    match run(&args.iter().map(String::as_str).collect::<Vec<_>>()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e:#}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod transaction_tests;
