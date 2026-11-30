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
