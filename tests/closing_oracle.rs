//! Independent numerical closing examples. Only the public CLI touches each database.
use std::fs;
use std::path::PathBuf;
use std::process::{Command, Output};
use std::sync::atomic::{AtomicUsize, Ordering};

struct Book(PathBuf);

impl Book {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let path = std::env::temp_dir().join(format!(
            "erp-close-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&path).unwrap();
        let book = Self(path);
        book.ok("init", &[]);
        book
    }
    fn invoke(&self, action: &str, args: &[&str]) -> Output {
        Command::new(env!("CARGO_BIN_EXE_erp"))
            .arg(action)
            .arg(self.0.join("book.db"))
            .args(args)
            .output()
            .unwrap()
    }
    fn ok(&self, action: &str, args: &[&str]) -> String {
        let cmd = self.invoke(action, args);
        assert!(
            cmd.status.success(),
            "{action} {args:?}: {}",
            String::from_utf8_lossy(&cmd.stderr)
        );
        String::from_utf8(cmd.stdout).unwrap()
    }
    fn run(&self, events: &str) {
        let path = self.0.join("book.erp");
        fs::write(&path, events).unwrap();
        self.ok("run", &[path.to_str().unwrap()]);
    }
    fn report(&self, day: &str, kind: &str) -> String {
        self.ok("report", &[day, kind])
    }
    fn amount(&self, day: &str, report: &str, account: &str) -> i64 {
        let text = self.report(day, report);
        text.lines()
            .skip(1)
            .find_map(|line| {
                let fields: Vec<_> = line.split('\t').collect();
                (fields[1] == account).then(|| fields[2].parse().unwrap())
            })
            .unwrap_or_else(|| panic!("{account} missing from {report}"))
    }
    fn reject_post(&self, event: &str) {
        let fields: Vec<_> = event.split_whitespace().collect();
        let cmd = self.invoke("post", &fields);
        assert!(!cmd.status.success(), "unexpected posting: {event}");
        assert!(
            !self.invoke("trace", &[fields[1]]).status.success(),
            "failed event retained document {}",
            fields[1]
        );
    }
}

impl Drop for Book {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn dollar_quote_is_yen_per_dollar_and_rounding_is_per_document() {
    let b = Book::new();
    b.run(
        "2027-12-30 I fx-invoice Ocean X 2027-12-30 2028-01-15 12345 149.1234
           2027-12-30 A fx-invoice Ocean Y 2027-12-30 2028-01-15 1 150.0000
           2027-12-30 B fx-invoice Ocean Z 2027-12-30 2028-01-15 1 150.0000
           2027-12-31 V1 fx-value I 147.2345
           2027-12-31 V2 fx-value I 148.8888
           2027-12-31 CLOSE close",
    );
    // USD 123.45 × JPY/USD 149.1234 = JPY 18409.283730. Each cent on A/B is
    // 1.5 JPY and rounds to 2, rather than summing the cents then rounding to 3.
    assert_eq!(
        b.amount("2027-12-30", "balance", "Trade receivables"),
        18409 + 2 + 2
    );
    // The two same-day valuations of I are 18176.099025 → 18380.322360.
    // Reporting at this key date must use the final quote in posting sequence.
    let exposure = b.report("2027-12-31", "fx");
    assert!(exposure.contains("I\tOcean\t12345\t18409\t1488888\t18380\t-29\n"));
    assert_eq!(
        b.amount("2027-12-31", "income", "Unrealized exchange difference"),
        29
    );
    b.run(
        "2028-01-15 MARK fx-value I 150.1250
           2028-01-15 COLLECT fx-receipt I 150.0125",
    );
    // The January valuation rounds to 18533. The final receipt rounds to 18519.
    // Against acquisition the realized gain is 110; against the December close
    // January's net exchange gain is 139, including release of the December loss.
    assert_eq!(b.amount("2028-01-15", "balance", "Bank"), 18519);
    assert_eq!(b.amount("2028-01-15", "balance", "Trade receivables"), 4);
    assert_eq!(
        b.amount("2028-01-15", "balance", "Receivables valuation adjustment"),
        0
    );
    assert_eq!(
        b.amount("2028-01-15", "income", "Realized exchange difference"),
        -110
    );
    assert_eq!(
        b.amount("2028-01-15", "income", "Unrealized exchange difference"),
        -29
    );
    assert_eq!(
        b.amount("2028-01-15", "income", "Profit for the month"),
        139
    );
    assert_eq!(b.report("2027-12-31", "fx"), exposure);
    b.ok("report", &["2028-01-15", "audit"]);
}

#[test]
fn late_depreciation_is_posted_now_and_disposal_uses_the_effective_day() {
    let b = Book::new();
    b.run(
        "2027-11-25 A acquire MID V A1 2027-11-25 2028-03-31 1010 11 6 2027-12
           2027-11-25 B acquire END V A2 2027-11-25 2028-03-31 1010 11 6 2027-12
           2027-12-31 DEC close
           2028-01-31 JAN close",
    );
    let january = b.report("2028-01-31", "assets");
    assert_eq!(b.amount("2028-01-31", "income", "Depreciation expense"), 0);
    // 2028 is a leap year. Feb 28 is a mid-month disposal day in this policy.
    // Dec+Jan floor(2*999/6) = 333 is overdue. It must be posted before retiring.
    b.reject_post("2028-02-28 SELL dispose MID 700");
    b.run(
        "2028-02-28 CATCH-A depreciate MID
           2028-02-28 SELL dispose MID 700
           2028-02-28 CATCH-B depreciate END",
    );
    assert_eq!(b.amount("2028-02-28", "balance", "Equipment at cost"), 1010);
    assert_eq!(
        b.amount("2028-02-28", "balance", "Accumulated depreciation"),
        -333
    );
    assert_eq!(
        b.amount(
            "2028-02-28",
            "income",
            "Loss on disposal (gain if negative)"
        ),
        -23
    );
    b.reject_post("2028-02-29 SCRAP dispose END 0");
    b.run(
        "2028-02-29 FEB-B depreciate END
           2028-02-29 SCRAP dispose END 0",
    );
    // Accumulated target at February end is floor(3*999/6) = 499. Asset B
    // has carrying cost 511, so abandonment with zero proceeds gives loss 511.
    assert_eq!(
        b.amount("2028-02-29", "income", "Depreciation expense"),
        333 + 499
    );
    assert_eq!(
        b.amount(
            "2028-02-29",
            "income",
            "Loss on disposal (gain if negative)"
        ),
        511 - 23
    );
    assert_eq!(
        b.amount("2028-02-29", "income", "Profit for the month"),
        -1320
    );
    assert_eq!(b.amount("2028-02-29", "balance", "Equipment at cost"), 0);
    assert_eq!(
        b.amount("2028-02-29", "balance", "Accumulated depreciation"),
        0
    );
    assert_eq!(b.amount("2028-02-29", "balance", "Trade payables"), 2020);
    assert_eq!(b.report("2028-01-31", "assets"), january);
    b.ok("report", &["2028-02-29", "audit"]);
}

#[test]
fn split_wage_charges_and_standard_cost_give_opposite_order_variances() {
    let b = Book::new();
    b.run(
        "2027-12-01 K po Frame KIT 4
           2027-12-01 W po Rim WHEEL 8
           2027-12-01 GK receive K 4
           2027-12-01 GW receive W 8
           2027-12-02 HI order 2
           2027-12-02 LO order 2
           2027-12-03 IH issue HI 2
           2027-12-03 IL issue LO 2
           2027-12-04 HA labor HI 1 2200
           2027-12-04 HB labor HI 1 2301
           2027-12-04 LA labor LO 2 3101
           2027-12-05 HF finish HI 1
           2027-12-05 LF finish LO 1
           2027-12-31 HV wip-value HI
           2027-12-31 LV wip-value LO
           2027-12-31 DEC close",
    );
    let last = b.report("2027-12-31", "orders");
    assert!(last.contains("HI\t2\t2\t2\t1\t20250\n"));
    assert!(last.contains("LO\t2\t2\t2\t1\t19550\n"));
    b.reject_post("2028-01-01 S settle-order HI");
    b.run(
        "2028-01-01 H2 finish HI 1
           2028-01-01 L2 finish LO 1
           2028-01-02 LS settle-order LO
           2028-01-03 HS settle-order HI",
    );
    // Each lot has 36,000 materials. At December end the remaining unit carries
    // floor(4501/2)=2250 or floor(3101/2)=1550 of labor. December has already
    // recognized +251 and -449 of the respective lifetime variances +501 and -899.
    assert_eq!(
        b.amount("2027-12-31", "income", "Production variance"),
        -198
    );
    assert_eq!(b.amount("2028-01-01", "balance", "Work in process"), -200);
    assert_eq!(b.amount("2028-01-02", "balance", "Work in process"), 250);
    assert_eq!(
        b.amount("2028-01-02", "income", "Production variance"),
        -450
    );
    assert_eq!(b.amount("2028-01-03", "balance", "Work in process"), 0);
    assert_eq!(b.amount("2028-01-03", "balance", "Finished goods"), 80000);
    assert_eq!(
        b.amount("2028-01-03", "income", "Production variance"),
        -200
    );
    assert_eq!(
        b.amount("2028-01-03", "income", "Profit for the month"),
        200
    );
    assert_eq!(b.report("2027-12-31", "orders"), last);
    b.ok("report", &["2028-01-03", "audit"]);
}

#[test]
fn bank_charge_changes_cash_once_matching_changes_only_evidence() {
    let b = Book::new();
    b.run(
        "2027-12-20 INV ar-invoice Customer S 2027-12-20 2027-12-31 10000
           2027-12-31 CASH cash Customer 10000 INV
           2027-12-31 CLR clear INV CASH
           2027-12-31 DEC close
           2028-01-01 ST bank-line P1 IN 9725",
    );
    b.reject_post("2028-01-01 MATCH reconcile ST CASH");
    // January's statement alone is evidence of settlement, not an extra receipt.
    assert_eq!(b.amount("2028-01-01", "balance", "Bank"), 10000);
    b.run(
        "2028-01-02 FEE journal B1 2028-01-01 5100 D 275 1000 C 275
           2028-01-02 MATCH reconcile ST CASH FEE
           2028-01-31 JAN close
           2028-02-01 UNDO unmatch MATCH",
    );
    assert_eq!(b.report("2027-12-31", "bank").lines().count(), 2);
    assert_eq!(b.report("2028-01-01", "bank").lines().count(), 3);
    assert_eq!(b.report("2028-01-31", "bank").lines().count(), 1);
    let pending = b.report("2028-02-01", "bank");
    assert!(pending.contains("bank\tST\tP1\t9725\n"));
    assert!(pending.contains("book\tCASH\t\t10000\n"));
    assert!(pending.contains("book\tFEE\t\t-275\n"));
    assert_eq!(
        b.amount("2028-01-31", "income", "Profit for the month"),
        -275
    );
    assert_eq!(b.amount("2028-02-01", "income", "Profit for the month"), 0);
    assert_eq!(b.amount("2028-02-01", "balance", "Bank"), 9725);
    assert_eq!(b.report("2028-02-01", "open").lines().count(), 1);
}

#[test]
fn an_incomplete_profitable_order_cannot_close_with_negative_inventory() {
    let b = Book::new();
    b.run(
        "2027-03-01 K po Frame KIT 100
           2027-03-01 W po Rim WHEEL 200
           2027-03-02 GK receive K 100
           2027-03-02 GW receive W 200
           2027-03-03 J order 100
           2027-03-04 M issue J 100
           2027-03-05 L labor J 100 100000
           2027-03-06 FG finish J 96",
    );
    // The order has actually absorbed 19,000 per bike, but each of 96 bikes
    // is transferred to finished goods at 20,000 before the period-end review.
    assert_eq!(b.amount("2027-03-30", "balance", "Work in process"), -20000);
    b.reject_post("2027-03-31 CLOSE close");
    b.run(
        "2027-03-31 REVALUE wip-value J
           2027-03-31 CLOSE close",
    );
    assert_eq!(
        b.amount("2027-03-31", "balance", "Work in process"),
        4 * 19000
    );
    assert_eq!(
        b.amount("2027-03-31", "balance", "Finished goods"),
        96 * 20000
    );
    assert_eq!(
        b.amount("2027-03-31", "income", "Production variance"),
        -96000
    );
    b.run(
        "2027-04-01 DONE finish J 4
           2027-04-01 SETTLE settle-order J",
    );
    assert_eq!(b.amount("2027-04-01", "balance", "Work in process"), 0);
    assert_eq!(
        b.amount("2027-04-01", "income", "Production variance"),
        -4000
    );
    b.ok("report", &["2027-04-01", "audit"]);
}

#[test]
fn previously_recognized_usd_receivable_can_be_valued_and_settled_at_zero_yen() {
    let b = Book::new();
    b.run("2027-06-30 AR fx-invoice C S1 2027-06-30 2027-08-01 1 150");
    // An explicitly referenced JPY receipt on this invoice could duplicate the
    // later gross settlement. The invoice's original open item must survive.
    b.reject_post("2027-07-01 PART cash C 1 AR");
    b.run(
        "2027-07-31 VAL fx-value AR 49.9999
           2027-07-31 CLOSED close",
    );
    assert!(
        b.report("2027-07-31", "fx")
            .contains("AR\tC\t1\t2\t499999\t0\t-2\n")
    );
    b.run("2027-08-01 RECEIPT fx-receipt AR 49.9999");
    assert_eq!(b.report("2027-08-01", "open").lines().count(), 1);
    assert_eq!(b.report("2027-08-01", "fx").lines().count(), 1);
    assert_eq!(b.amount("2027-08-01", "balance", "Bank"), 0);
    assert_eq!(
        b.amount("2027-08-01", "income", "Realized exchange difference"),
        2
    );
    assert_eq!(
        b.amount("2027-08-01", "income", "Unrealized exchange difference"),
        -2
    );
    b.ok("report", &["2027-08-01", "audit"]);
}

#[test]
fn tax_reductions_reconcile_in_their_own_month_after_cash_discount() {
    let book = Book::new();
    book.run(include_str!("../cases/invoice-tax.erp"));
    let july = book.report("2026-07-31", "tax-summary");
    assert!(july.contains("I75\tinput\t1000\t75\t1075"));
    assert!(july.contains("O75\toutput\t2000\t150\t2150"));
    let august = book.report("2026-08-31", "tax-summary");
    assert!(august.contains("I75\tinput\t-200\t-15\t-215"));
    // 1,075 price credit plus 22 gross cash discount. Allocated output tax
    // after both reductions rounds 1,097 * 150 / 2,150 to 77.
    assert!(august.contains("O75\toutput\t-1020\t-77\t-1097"));
    assert_eq!(book.amount("2026-08-31", "balance", "Bank"), 10193);
    assert_eq!(
        book.amount("2026-08-31", "balance", "Deductible input tax"),
        60
    );
    assert_eq!(book.amount("2026-08-31", "balance", "Output tax"), 73);
    assert_eq!(
        book.amount("2026-08-31", "income", "Profit for the month"),
        -820
    );
    assert_eq!(book.report("2026-08-31", "open").lines().count(), 1);
    assert!(
        book.report("2026-08-31", "audit")
            .contains("Output tax\t-73\t-73")
    );
}

#[test]
fn taxable_invoice_rounds_once_and_returns_the_last_yen() {
    let book = Book::new();
    book.reject_post("2026-01-01 BAD ap-invoice V R 2026-01-01 2026-02-01 20 O75 NET");
    book.reject_post("2026-01-01 CAP ar-invoice C R 2026-01-01 2026-02-01 1000000000 O75 NET");
    book.run("2026-01-01 A ar-invoice C R 2026-01-01 2026-02-01 20 O75 NET\n2026-01-02 B credit-note A CN1 2026-01-02 6\n2026-01-03 C credit-note A CN2 2026-01-03 8\n2026-01-04 D credit-note A CN3 2026-01-04 8");
    // Invoice-level rounding: 20 * 7.5% = 1.50, which becomes 2.
    let detail = book.report("2026-01-04", "tax");
    for row in [
        "NET\t750\t20\t2\t22",
        "REDUCTION\t750\t-5\t-1\t-6",
        "REDUCTION\t750\t-8\t0\t-8",
        "REDUCTION\t750\t-7\t-1\t-8",
    ] {
        assert!(detail.contains(row), "{row}: {detail}");
    }
    book.reject_post("2026-01-05 E credit-note A CN4 2026-01-04 1");
    assert_eq!(book.amount("2026-01-04", "balance", "Output tax"), 0);
    book.run("2026-01-05 Z ap-invoice V ZERO 2026-01-05 2026-02-01 100 I0 NET\n2026-01-05 N ap-invoice V OMIT 2026-01-05 2026-02-01 100");
    assert!(
        book.report("2026-01-05", "tax")
            .contains("I0\tinput\tNET\t0\t100\t0\t100")
    );
    assert!(!book.report("2026-01-05", "tax").contains("\tN\tN\t"));
}

#[test]
fn partial_supplier_bills_release_only_the_order_value_of_units_invoiced() {
    let b = Book::new();
    let events = include_str!("../cases/partial-invoices.erp");
    let (start, end) = events.split_once("2026-08-05 OK-81").unwrap();
    b.run(start);
    b.reject_post("2026-08-04 BADPAY pay AP-81");
    b.reject_post("2026-08-04 EXTRA bill-part DOCK-2 2 6400");
    b.reject_post("2026-08-04 REBILL bill DOCK-1 1");
    b.run(&format!("2026-08-05 OK-81{end}"));
    let july = b.report("2026-07-31", "grir");
    assert!(july.contains("DOCK-1\tPO-7\tRIMWORKS\tWHEEL\t2\t6400"));
    assert!(july.contains("DOCK-2\tPO-7\tRIMWORKS\tWHEEL\t4\t12800"));
    assert_eq!(b.amount("2026-07-31", "balance", "GR/IR clearing"), 19200);
    assert_eq!(
        b.amount("2026-07-31", "income", "Purchase price variance"),
        2640
    );
    assert_eq!(b.amount("2026-08-31", "balance", "GR/IR clearing"), 3200);
    assert_eq!(b.amount("2026-08-31", "balance", "Bank"), 78296);
    assert_eq!(b.amount("2026-08-31", "balance", "Trade payables"), 9944);
    assert_eq!(
        b.amount("2026-08-31", "balance", "Deductible input tax"),
        2208
    );
    assert_eq!(
        b.amount("2026-08-31", "income", "Purchase price variance"),
        0
    );
    assert!(
        b.report("2026-08-31", "purchases")
            .contains("10\t10\t9\t0\t1\t3200\t500")
    );
    let history = b.report("2026-08-02", "purchase-history");
    assert_eq!(history.lines().count(), 5);
    assert!(history.contains("AP-81\tbill\tDOCK-1\t0\t2\t0\t0\t-6400\t6750\t350\tprice-variance"));
    assert!(!history.contains("AP-82"));
    let checks = b.report("2026-08-04", "invoice-check");
    assert!(checks.contains("AP-71\tDOCK-1\tPO-7\t4\t12800\t13440\t640\t\n"));
    assert!(checks.contains("AP-81\tDOCK-1\tPO-7\t2\t6400\t6750\t350\tprice-variance"));
    assert!(b.report("2026-08-04", "paylist").contains("7256\tblocked"));
    assert!(
        b.report("2026-08-05", "paylist")
            .contains("7256\tdue\tSigned-amendment")
    );
    assert!(
        b.report("2026-08-31", "audit")
            .contains("GR/IR\t-3200\t-3200")
    );
}

#[test]
fn january_keeps_december_profit_out_of_current_turnover() {
    let b = Book::new();
    b.run(include_str!("../cases/new-year-close.erp"));
    let dec = "2026-12-31";
    let jan = "2027-01-31";
    assert_eq!(b.amount(dec, "income", "Profit for the month"), 15000);
    assert_eq!(b.amount(jan, "income", "Profit for the month"), -300);
    assert_eq!(b.amount(jan, "balance", "Accumulated earnings"), 14700);
    assert_eq!(b.amount(jan, "balance", "Bank"), 114700);
    let trial = b.report(jan, "fiscal");
    for row in [
        "1000\tBank\t100000\t30000\t15300\t114700",
        "2300\tAccrued expenses\t-15000\t15000\t0\t0",
        "5100\tOperating expenses\t0\t15300\t15000\t300",
        "RE-BF\tRetained earnings brought forward\t-15000\t0\t0\t-15000",
    ] {
        assert!(trial.contains(row), "{row}: {trial}");
    }
    let maps = b.report(jan, "carryforward");
    assert!(maps.contains("4000\tSales revenue\tRE-BF\t-30000"));
    assert!(maps.contains("5100\tOperating expenses\tRE-BF\t15000"));
    let december = b.report(dec, "accruals");
    assert!(december.contains("DEC-POWER\t12000\t2027-01-01\t\t\t\t12000"));
    let january = b.report(jan, "accruals");
    assert!(january.contains("DEC-POWER\t12000\t2027-01-01\tUNDO\tINV-P\t12500\t0"));
    assert!(
        b.report(dec, "audit")
            .contains("Accrued expenses\t-15000\t-15000")
    );
}

#[test]
fn a_failed_group_reversal_returns_every_accrual_to_the_register() {
    let b = Book::new();
    b.run("2024-02-29 X accrue V FEB-X 70 2024-03-01\n2024-02-29 Y accrue W FEB-Y 80 2024-03-03");
    b.reject_post("2024-03-01 BAD reverse-accrual X Y");
    assert!(
        b.report("2024-03-01", "close-review")
            .contains("Accrual reversal\tX\t70")
    );
    assert_eq!(b.amount("2024-03-01", "balance", "Accrued expenses"), 150);
    b.run("2024-03-02 XP reverse-accrual X\n2024-03-03 YP reverse-accrual Y\n2024-03-04 I ap-invoice W REF 2024-02-29 2024-03-15 99");
    b.reject_post("2024-03-04 TWICE reverse-accrual X");
    b.reject_post("2024-03-04 FOREIGN match-accrual X I");
    assert_eq!(b.amount("2024-02-29", "balance", "Accrued expenses"), 150);
    assert_eq!(b.amount("2024-03-04", "balance", "Accrued expenses"), 0);
}

#[test]
fn extension_ledger_adds_only_its_deltas_and_preserves_underlying_postings() {
    let b = Book::new();
    b.run(include_str!("../cases/management-ledger.erp"));
    let nov = "2026-11-30";
    let dec = "2026-12-31";
    assert_eq!(b.amount(nov, "income", "Profit for the month"), 40000);
    assert!(
        b.ok("report", &[nov, "income", "MG"])
            .contains("Profit for the month\t32500")
    );
    assert!(
        b.ok("report", &[dec, "income", "MG"])
            .contains("Profit for the month\t1300")
    );
    assert!(
        b.ok("report", &[dec, "balance", "MG"])
            .contains("Accumulated earnings\t33800")
    );
    assert!(
        b.ok("report", &[dec, "balance", "MG"])
            .contains("Warranty provision\t6200")
    );
    assert!(
        b.report(dec, "ledger-bridge")
            .contains("2400\tWarranty provision\t0\t-6200\t-6200")
    );
    assert_eq!(b.ok("account", &[nov, "5120", "0L"]).lines().count(), 1);
    assert!(b.ok("account", &[nov, "5120", "MG"]).contains("7500\tMG"));
    assert!(
        b.ok("trace", &["EST", nov])
            .contains("Warranty expense\t7500\tMG")
    );
    assert!(!b.report(nov, "journal").contains("EST\tadjust"));
    assert!(
        b.ok("report", &[nov, "journal", "MG"])
            .contains("Operating expenses\t10000\t0L")
    );
    assert!(
        b.ok("report", &["2027-01-01", "fiscal", "MG"])
            .contains("Retained earnings brought forward\t-33800")
    );
    assert!(
        b.report("2027-01-01", "fiscal")
            .contains("Retained earnings brought forward\t-40000")
    );
    b.reject_post("2027-01-02 X reverse-adjust EST");
    b.reject_post("2027-01-02 X adjust MG SALE MEM 2027-01-02 1100 D 9 2400 C 9");
    b.reject_post("2027-01-02 X adjust MG SALE MEM 2027-01-02 5120 D 9 2400 C 8");
    assert_eq!(
        b.ok("report", &[dec, "cash-bridge", "MG"]).lines().last(),
        Some("check\tUnexplained\t0")
    );
}
