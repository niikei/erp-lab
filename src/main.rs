use anyhow::{Result, bail};
use fi_ledger_lab::{bank_file, cutover, ledger, report, statement, store, web};
use std::{env, fs, path::Path, process::ExitCode};

const HELP: &str = r#"ERP Lab · JPY
erp qas-buffer USER                      display the fictitious QAS user buffer
erp qas-check USER TCODE COMPANY         evaluate one QAS exercise request
erp init DB [COMPANY_CODE]
erp run DB FILE                         replay whitespace-delimited events (# comments)
erp simulate DB DATE ID ACTION [ARGS...]  preview a posting and its accounting effects
erp post DB DATE ID ACTION [ARGS...]    post one event
erp report DB AS_OF [all|trial|fsv|fsv-map|ledger-bridge|fiscal|carryforward|accruals|balance|income|cash-bridge|pool-interest|pool-rates|pool-loans|posting-figures|open|posting-periods|journal-verification|partner-items|cash-matches|aging|dunning|dunning-history|terms|advances|advance-requests|paylist|payment-history|payment-evidence|bank|bank-files|bank-monitor|bank-evidence|fx|assets|stock|orders|costing|center-actuals|center-lines|distribution|purchases|purchase-history|invoice-check|gl-items|gl-clear-proposal|grir|grir-position|grir-maintenance|tax|tax-summary|close-review|journal|audit] [0L|MG]
erp account-periods DB AS_OF CODE [0L|MG]        monthly opening, debit, credit and closing
erp account DB AS_OF CODE [0L|MG]               drill from an account to its journal
erp bank-file DB IMPORT_DATE FILE.xml preview|post   reconcile and import booked bank entries
erp bank-balances DB INQUIRY_DATE STATEMENT_DATE   inspect bank-reported and value-date balances
erp cash-position DB AS_OF   compare bank-based positions with and without confirmed transfer flows
erp cash-forecast DB KEY_DATE UNTIL RESERVE_JPY [REQUESTS.json]       dated JPY cash forecast and source items (JSON)
erp pool-plan PLANT_DB HEADER_DB AS_OF both|up|down TARGET_JPY MIN_JPY MAX_JPY
erp cutover-export DB AS_OF                 export G/L balances and open-item evidence as JSON
erp gl-items DB KEY_DATE ACCOUNT [ALL|OPEN|CLEARED [0L|MG [FROM|- [PO]]]]
erp compare-statements DB REPORTING_DATE COMPARISON_DATE [LEDGER [COMPARISON_LEDGER]]
erp statement DB AS_OF VERSION.json [summary|map] [0L|MG]   apply a financial statement version
erp serve DB [PORT]                     open local browser workbench (default 8765)
erp trace DB DOCUMENT_ID [AS_OF]                sources, entries and subsequent documents

Event arguments (JPY per unit, whole quantities, dates YYYY-MM-DD)
  capital AMOUNT                   expense AMOUNT
  po VENDOR KIT|WHEEL QTY [UNIT_JPY [UPPER_TOL_BPS]]     receive PO QTY
  bill RECEIPT AMOUNT [DUE] [I75|I0 NET|GROSS]    pay BILL [CREDIT_NOTE...]
  grir-confirm PO SUPPLIER_REFERENCE      grir-maintain CONFIRMATION
  gl-clear PO                            gl-reset CLEARING REASON
  grir-cancel MAINTENANCE REASON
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
  verify-submit REQUESTER PROCESSOR POSTING_DATE REF DOC_DATE ACCOUNT D|C AMOUNT ...
  verify-reject SUBMISSION PROCESSOR REASON    verify-approve SUBMISSION PROCESSOR
  verify-resubmit LAST_DECISION REQUESTER PROCESSOR POSTING_DATE REF DOC_DATE ACCOUNT D|C AMOUNT ...
  distribute SOURCE LINE RECEIVER WEIGHT RECEIVER WEIGHT [RECEIVER WEIGHT...]
  credit-note INVOICE REF DOC_DATE AMOUNT
  terms INVOICE BASELINE DAYS BPS [DAYS BPS]
  discount-pay BILL ACTUAL_CASH [CREDIT_NOTE...]
  discount-receive INVOICE ACTUAL_CASH [CREDIT_NOTE...]
  fx-invoice CUSTOMER REF DOC_DATE DUE USD_CENTS JPY_PER_USD
  fx-value INVOICE JPY_PER_USD     fx-receipt INVOICE JPY_PER_USD
  acquire TAG VENDOR REF DOC_DATE DUE COST SALVAGE LIFE_MONTHS START_YYYY-MM
  depreciate TAG                   dispose TAG PROCEEDS
  advance-request SUPPLIER REF DUE AMOUNT  advance-pay REQUEST AMOUNT
  advance-direct SUPPLIER REF AMOUNT     advance-apply ADVANCE INVOICE AMOUNT
  advance-refund ADVANCE AMOUNT
  pay-propose SUPPLIER NEXT_RUN_DATE     pay-run PROPOSAL
  block BILL REASON                release BILL REASON
  dun-block INVOICE REASON         dun-release INVOICE REASON
  dun-propose CUSTOMER             dun-notice PROPOSAL
  adjust MG SOURCE REF DOC_DATE ACCOUNT D|C AMOUNT [ACCOUNT D|C AMOUNT...]
  reverse-adjust MG_DOCUMENT
  accrue VENDOR SERVICE_REF AMOUNT PLANNED_REVERSAL
  reverse-accrual ACCRUAL [ACCRUAL...]     match-accrual ACCRUAL SUPPLIER_INVOICE
  for an outgoing pool-lend or pool-repay, append F111 REQUEST RELEASE_DAY DUE_DAY RUN_ID RECEIVER
    to replay the released instruction in the payer's ledger and credit outgoing bank clearing
  transfer-debit PAYMENT_DOCUMENT IMPORTED_STATEMENT_ITEM    recognize the confirmed bank debit
  pool-rate LOAN EFFECTIVE_DATE RATE_BP       pool-interest LOAN NOTICE FIRST_DAY EXCLUSIVE_END
  pool-interest-pay ACCRUAL BANK_REFERENCE AMOUNT    pool-interest-receive ACCRUAL BANK_REFERENCE AMOUNT
  pool-lend BORROWER BANK_REFERENCE AMOUNT     pool-borrow LENDER BANK_REFERENCE AMOUNT
  pool-repay BORROWING BANK_REFERENCE AMOUNT    pool-collect LOAN BANK_REFERENCE AMOUNT
  bank-line REFERENCE IN|OUT AMOUNT
  reconcile STATEMENT DOCUMENT [DOCUMENT...]   unmatch MATCH
  negative-reverse ORIGINAL DUPLICATE|WRONG-ACCOUNT  deduct original G/L turnover
  reverse CASH_OR_EXPENSE_OR_CAPITAL_OR_JOURNAL_OR_DISTRIBUTION  close
"#;

fn run(args: &[&str]) -> Result<()> {
    match args {
        ["qas-buffer", user] => println!(
            "{}",
            serde_json::to_string_pretty(fi_ledger_lab::authorization::buffer(user)?)?
        ),
        ["qas-check", user, tcode, company] => println!(
            "{}",
            serde_json::to_string_pretty(&fi_ledger_lab::authorization::check(
                user, tcode, company
            )?)?
        ),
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
        ["cash-position", path, day] => {
            let mut db = store::database(Path::new(path), false, true)?;
            let snapshot = db.transaction()?;
            println!(
                "{}",
                serde_json::to_string_pretty(&fi_ledger_lab::cash_position::at(&snapshot, day)?)?
            );
        }
        ["bank-balances", path, day, through] => {
            let mut db = store::database(Path::new(path), false, true)?;
            let snapshot = db.transaction()?;
            println!(
                "{}",
                serde_json::to_string_pretty(&fi_ledger_lab::bank_balances::at(
                    &snapshot, day, through
                )?)?
            );
        }
        [
            "pool-plan",
            plant,
            header,
            day,
            direction,
            target,
            minimum,
            maximum,
        ] => {
            let plant = store::database(Path::new(plant), false, true)?;
            let header = store::database(Path::new(header), false, true)?;
            let proposal = fi_ledger_lab::concentration(
                &plant, &header, day, direction, target, minimum, maximum,
            )?;
            println!("{}", serde_json::to_string_pretty(&proposal)?);
        }
        ["cutover-export", path, day] => {
            let mut db = store::database(Path::new(path), false, true)?;
            println!("{}", cutover::extract(&mut db, day)?);
        }
        ["init", path, company @ ..] if company.len() <= 1 => {
            let db = store::database(Path::new(path), true, false)?;
            if let Some(code) = company.first() {
                store::initialize_company(&db, code)?;
            }
            println!("ready {path}");
        }
        ["run", path, file] => {
            let input = fs::read_to_string(file)?;
            let mut db = store::database(Path::new(path), false, false)?;
            let (posted, replayed) = store::replay(&mut db, &input, file)?;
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
                ("supplier advance", preview.advances),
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
            action @ ("report" | "trace" | "account" | "account-periods" | "statement" | "gl-items"
            | "compare-statements" | "cash-forecast"),
            path,
            args @ ..,
        ] => {
            let mut db = store::database(Path::new(path), false, true)?;
            let snapshot = db.transaction()?;
            let text = match (*action, args) {
                ("cash-forecast", [day, until, reserve, files @ ..]) if files.len() <= 1 => {
                    let requests: Vec<fi_ledger_lab::cash_flow::PaymentRequest> =
                        match files.first() {
                            Some(file) => serde_json::from_slice(&fs::read(file)?)?,
                            None => Vec::new(),
                        };
                    serde_json::to_string_pretty(&fi_ledger_lab::cash_flow::analyze(
                        &snapshot,
                        day,
                        until,
                        reserve.parse()?,
                        &requests,
                    )?)?
                }
                ("gl-items", [day, code, options @ ..]) if options.len() <= 4 => report::gl_items(
                    &snapshot,
                    day,
                    ledger::Ledger::parse(options.get(1).unwrap_or(&"0L"))?,
                    Some(code),
                    options.first().unwrap_or(&"ALL"),
                    options.get(2).copied().filter(|v| *v != "-"),
                    options.get(3).copied(),
                )?,
                ("compare-statements", [day, comparison, rest @ ..]) if rest.len() <= 2 => {
                    let ledger = ledger::Ledger::parse(rest.first().unwrap_or(&"0L"))?;
                    let other = rest
                        .get(1)
                        .map(|s| ledger::Ledger::parse(s))
                        .transpose()?
                        .unwrap_or(ledger);
                    statement::compare(&snapshot, day, ledger, comparison, other)?
                }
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
                ("account-periods", [day, code, rest @ ..]) if rest.len() <= 1 => {
                    report::account_periods(
                        &snapshot,
                        day,
                        code,
                        ledger::Ledger::parse(rest.first().unwrap_or(&"0L"))?,
                    )?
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
