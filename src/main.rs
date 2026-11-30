mod factory;
mod finance;
mod report;
mod store;
use anyhow::{Context, Result, bail};
use std::{env, fs, path::Path, process::ExitCode};

const HELP: &str = r#"ERP Lab · L001 · JPY
erp init DB
erp run DB FILE                         replay whitespace-delimited events (# comments)
erp post DB DATE ID ACTION [ARGS...]    post one event
erp report DB AS_OF [all|trial|balance|income|open|aging|stock|orders|grir|journal|audit]
erp account DB AS_OF CODE               drill from an account to its journal
erp trace DB DOCUMENT_ID                sources, entries and subsequent documents

Event arguments (JPY per unit, whole quantities, dates YYYY-MM-DD)
  capital AMOUNT                   expense AMOUNT
  po VENDOR KIT|WHEEL QTY          receive PO QTY
  bill RECEIPT TOTAL_JPY [DUE]           pay BILL
  order QTY                        issue ORDER QTY
  labor ORDER QTY                  finish ORDER QTY
  ship CUSTOMER QTY                invoice SHIPMENT UNIT_PRICE [DUE]
  cash CUSTOMER AMOUNT [INVOICE]   clear INVOICE PAYMENT [PAYMENT...]
  residual INVOICE PAYMENT [PAYMENT...]    reset CLEARING
  reverse CASH_OR_EXPENSE_OR_CAPITAL       close
"#;

fn run(args: &[&str]) -> Result<()> {
    match args {
        [] | ["help" | "--help" | "-h"] => print!("{HELP}"),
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
        [action @ ("report" | "trace" | "account"), path, args @ ..] => {
            let mut db = store::database(Path::new(path), false, true)?;
            let snapshot = db.transaction()?;
            let text = match (*action, args) {
                ("report", [day, rest @ ..]) if rest.len() <= 1 => {
                    store::date(day)?;
                    report::run(&snapshot, day, rest.first().unwrap_or(&"all"))?
                }
                ("account", [day, code]) => {
                    store::date(day)?;
                    report::account(&snapshot, day, code)?
                }
                ("trace", [id]) => report::trace(&snapshot, id)?,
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
