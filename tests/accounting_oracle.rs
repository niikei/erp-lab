//! Black-box accounting oracles. No report, SQL query, case file or function from the ERP
//! is used to calculate expectations. Every read starts a new process against the saved DB.
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::PathBuf,
    process::{Command, Output},
    sync::atomic::{AtomicUsize, Ordering},
};

struct Books(PathBuf);

impl Books {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let directory = std::env::temp_dir().join(format!(
            "erp-accounting-oracle-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&directory).unwrap();
        let books = Self(directory);
        books.command("init", &[]);
        books
    }

    fn invoke(&self, verb: &str, args: &[&str]) -> Output {
        Command::new(env!("CARGO_BIN_EXE_erp"))
            .arg(verb)
            .arg(self.0.join("ledger.db"))
            .args(args)
            .output()
            .unwrap()
    }

    fn command(&self, verb: &str, args: &[&str]) -> String {
        let result = self.invoke(verb, args);
        assert!(
            result.status.success(),
            "{verb} {args:?}: {}",
            String::from_utf8_lossy(&result.stderr)
        );
        String::from_utf8(result.stdout).unwrap()
    }

    fn run(&self, events: &str) {
        let file = self.0.join("events.erp");
        fs::write(&file, events).unwrap();
        self.command("run", &[file.to_str().unwrap()]);
    }

    fn report(&self, day: &str, report: &str) -> String {
        self.command("report", &[day, report])
    }
}

impl Drop for Books {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

struct Scenario {
    lots: i64,
    issued: i64,
    worked: i64,
    finished: i64,
    shipped: i64,
    price: i64,
    partial: i64,
    expense: i64,
    capital: i64,
    kit_variance: i64,
    wheel_variance: i64,
}

impl Scenario {
    fn new(seed: u32) -> Self {
        let mut state = seed;
        // Deterministic inputs. A falling unit count leaves material at each stage,
        // including some material issued to jobs where no labor has yet been booked.
        let mut draw = |width| {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            i64::from((state >> 8) % width)
        };
        let shipped = 1 + draw(11);
        let finished = shipped + 1 + draw(5);
        let worked = finished + 1 + draw(3);
        let issued = worked + 1 + draw(3);
        let lots = issued + 1 + draw(5);
        let price = if seed.is_multiple_of(2) {
            16_000 + draw(3900)
        } else {
            25_000 + draw(8000)
        };
        let partial = 1 + draw((shipped * price - 1) as u32);
        let direction = if seed.is_multiple_of(2) { -1 } else { 1 };
        Self {
            lots,
            issued,
            worked,
            finished,
            shipped,
            price,
            partial,
            expense: 1 + draw(18_000),
            capital: 1_200_000 + draw(30_000),
            kit_variance: direction * (1 + draw(899)),
            wheel_variance: -direction * (1 + draw(399)),
        }
    }

    fn start(&self, month: &str, last: &str) -> String {
        let Self {
            lots,
            issued,
            worked,
            finished,
            shipped,
            price,
            partial,
            expense,
            capital,
            ..
        } = self;
        let wheels = lots * 2;
        let actual_kit_bill = lots * 12_000 + self.kit_variance;
        format!(
            "{month}-01 CAP capital {capital}
             {month}-02 PK po Metal KIT {lots}
             {month}-02 PW po Spoke WHEEL {wheels}
             {month}-04 GK receive PK {lots}
             {month}-04 GW receive PW {wheels}
             {month}-05 BK bill GK {actual_kit_bill}
             {month}-06 JOB order {issued}
             {month}-07 ISSUE issue JOB {issued}
             {month}-08 LABOR labor JOB {worked}
             {month}-09 FG finish JOB {finished}
             {month}-11 SH ship City {shipped}
             {month}-11 SALE invoice SH {price}
             {month}-15 BANK cash City {partial} SALE
             {month}-19 FEE expense {expense}
             {last} END close"
        )
    }

    fn settle(&self, month: &str) -> String {
        let actual_wheel_bill = self.lots * 2 * 3000 + self.wheel_variance;
        let due = self.shipped * self.price - self.partial;
        format!(
            "{month}-01 BW bill GW {actual_wheel_bill}
             {month}-02 REM residual SALE BANK
             {month}-05 CASH cash City {due} REM
             {month}-05 MATCH clear REM CASH
             {month}-06 PM pay BK
             {month}-07 PS pay BW"
        )
    }

    fn verify(&self, books: &Books, day: &str, settled: bool) {
        let kit = self.lots * 12_000;
        let wheel = self.lots * 2 * 3000;
        let materials = kit + wheel;
        let material_used = self.issued * 18_000;
        let wages = self.worked * 2000;
        let output = self.finished * 20_000;
        let cogs = self.shipped * 20_000;
        let sales = self.shipped * self.price;
        let kit_bill = kit + self.kit_variance;
        let wheel_bill = wheel + self.wheel_variance;
        let billed = kit_bill + if settled { wheel_bill } else { 0 };
        let paid = if settled { billed } else { 0 };
        let cash_in = if settled { sales } else { self.partial };
        let wheel_variance = if settled { self.wheel_variance } else { 0 };
        let variance = self.kit_variance + wheel_variance;
        let bank = self.capital + cash_in - paid - wages - self.expense;
        let receivables = sales - cash_in;
        let raw = materials - material_used;
        let work_in_process =
            (self.issued - self.finished) * 18_000 + (self.worked - self.finished) * 2000;
        let finished_goods = (self.finished - self.shipped) * 20_000;
        let payables = billed - paid;
        let grir = if settled { 0 } else { wheel };
        let profit = sales - cogs - self.expense - variance;
        let assets = bank + receivables + raw + work_in_process + finished_goods;

        // Gross flows matter: an equal debit and credit disappear from the net balance.
        let mut trial = BTreeMap::new();
        let mut totals = [0; 4];
        for (code, debit, credit) in [
            ("1000", self.capital + cash_in, wages + paid + self.expense),
            ("1100", sales, cash_in),
            ("1110", 0, 0),
            ("1150", 0, 0),
            ("1160", 0, 0),
            ("1161", 0, 0),
            ("2161", 0, 0),
            ("4100", 0, 0),
            ("5600", 0, 0),
            ("2160", 0, 0),
            ("1300", 0, 0),
            ("1310", 0, 0),
            ("1400", 0, 0),
            ("2185", 0, 0),
            ("2200", 0, 0),
            ("2300", 0, 0),
            ("2400", 0, 0),
            ("5120", 0, 0),
            ("1200", materials, material_used),
            ("1210", material_used + wages, output),
            ("1220", output, cogs),
            ("2000", paid, billed),
            ("2100", if settled { materials } else { kit }, materials),
            ("3000", 0, self.capital),
            ("4000", 0, sales),
            ("5000", cogs, 0),
            ("5100", self.expense, 0),
            ("5300", 0, 0),
            ("5400", 0, 0),
            ("5410", 0, 0),
            ("5500", 0, 0),
            ("5510", 0, 0),
            (
                "5200",
                self.kit_variance.max(0) + wheel_variance.max(0),
                (-self.kit_variance).max(0) + (-wheel_variance).max(0),
            ),
        ] {
            let cells = [
                debit,
                credit,
                (debit - credit).max(0),
                (credit - debit).max(0),
            ];
            trial.insert(code.to_string(), cells);
            for (total, cell) in totals.iter_mut().zip(cells) {
                *total += cell;
            }
        }
        assert_eq!(totals[0], totals[1]);
        assert_eq!(totals[2], totals[3]);
        trial.insert("TOTAL".into(), totals);
        assert_eq!(
            numeric_rows(&books.report(day, "trial"), 0),
            trial,
            "{day} trial"
        );

        let balance = named_amounts([
            ("Bank", bank),
            ("Trade receivables", receivables),
            ("Receivables valuation adjustment", 0),
            ("Supplier down payments", 0),
            ("Intercompany pool loans receivable", 0),
            ("Intercompany pool loans payable", 0),
            ("Outgoing bank transfer clearing", 0),
            ("Intercompany interest receivable", 0),
            ("Intercompany interest payable", 0),
            ("Equipment at cost", 0),
            ("Accumulated depreciation", 0),
            ("Deductible input tax", 0),
            ("Output tax", 0),
            ("Accrued expenses", 0),
            ("Warranty provision", 0),
            ("Raw materials", raw),
            ("Work in process", work_in_process),
            ("Finished goods", finished_goods),
            ("Trade payables", payables),
            ("GR/IR clearing", grir),
            ("Share capital", self.capital),
            ("Accumulated earnings", profit),
            ("Assets", assets),
            (
                "Liabilities and equity",
                self.capital + profit + payables + grir,
            ),
        ]);
        assert_eq!(assets, self.capital + profit + payables + grir);
        assert_eq!(
            numeric_rows(&books.report(day, "balance"), 1),
            balance,
            "{day} balance"
        );

        let income = [
            if settled { 0 } else { sales },
            if settled { 0 } else { cogs },
            if settled { 0 } else { self.expense },
            0,
            if settled {
                wheel_variance
            } else {
                self.kit_variance
            },
            0,
            0,
            0,
            0,
            0,
            if settled { -wheel_variance } else { profit },
            0,
            0,
        ];
        let names = [
            "Sales revenue",
            "Cost of goods sold",
            "Operating expenses",
            "Warranty expense",
            "Purchase price variance",
            "Production variance",
            "Unrealized exchange difference",
            "Realized exchange difference",
            "Depreciation expense",
            "Loss on disposal (gain if negative)",
            "Profit for the month",
            "Intercompany interest income",
            "Intercompany interest expense",
        ];
        assert_eq!(
            numeric_rows(&books.report(day, "income"), 1),
            named_amounts(names.into_iter().zip(income)),
            "{day} income"
        );

        let stock = [
            ("KIT", self.lots - self.issued, 12_000),
            ("WHEEL", 2 * (self.lots - self.issued), 3000),
            ("BIKE", self.finished - self.shipped, 20_000),
        ]
        .into_iter()
        .map(|(sku, n, unit)| (sku.to_string(), [n, unit, n * unit]))
        .collect();
        assert_eq!(
            numeric_rows(&books.report(day, "stock"), 0),
            stock,
            "{day} stock"
        );

        let open = if settled {
            Vec::new()
        } else {
            vec![
                format!("SALE\t1100\tCity\t{sales}"),
                format!("BANK\t1100\tCity\t{}", -cash_in),
                format!("BK\t2000\tMetal\t{}", -kit_bill),
            ]
        };
        assert_eq!(
            data_rows(&books.report(day, "open")),
            open.into_iter().collect(),
            "{day} items"
        );
    }
}

fn numeric_rows<const N: usize>(tsv: &str, key: usize) -> BTreeMap<String, [i64; N]> {
    let mut result = BTreeMap::new();
    for line in tsv.lines().skip(1) {
        let cells: Vec<_> = line.split('\t').collect();
        let values = std::array::from_fn(|offset| cells[cells.len() - N + offset].parse().unwrap());
        assert!(
            result.insert(cells[key].to_string(), values).is_none(),
            "duplicate key: {line}"
        );
    }
    result
}

fn named_amounts<'a>(
    pairs: impl IntoIterator<Item = (&'a str, i64)>,
) -> BTreeMap<String, [i64; 1]> {
    pairs
        .into_iter()
        .map(|(name, n)| (name.to_string(), [n]))
        .collect()
}

fn data_rows(tsv: &str) -> BTreeSet<String> {
    tsv.lines().skip(1).map(str::to_owned).collect()
}

#[test]
fn independent_factory_accounts_across_months() {
    for (seed, first, last, second) in [
        (2, "2024-02", "2024-02-29", "2024-03"),
        (31, "2025-12", "2025-12-31", "2026-01"),
        (304, "2027-01", "2027-01-31", "2027-02"),
        (913, "2028-05", "2028-05-31", "2028-06"),
    ] {
        let model = Scenario::new(seed);
        let books = Books::new();
        books.run(&model.start(first, last));
        model.verify(&books, last, false);
        let closed_reports = books.report(last, "all");
        books.run(&model.settle(second));
        model.verify(&books, &format!("{second}-08"), true);
        // Gross supplier claims have been posted, both payments are still pending,
        // and residual-item clearing has not occurred at this intermediate cutoff.
        let rows = data_rows(&books.report(&format!("{second}-01"), "open"));
        let actual_wheel_bill = model.lots * 2 * 3000 + model.wheel_variance;
        assert!(rows.contains(&format!("BW\t2000\tSpoke\t{}", -actual_wheel_bill)));
        assert_eq!(rows.len(), 4);
        let remainder = model.shipped * model.price - model.partial;
        let residuals = data_rows(&books.report(&format!("{second}-02"), "open"));
        assert_eq!(residuals.len(), 3);
        assert!(residuals.contains(&format!("REM\t1100\tCity\t{remainder}")));
        assert_eq!(
            books.report(last, "all"),
            closed_reports,
            "historical cutoff {last}"
        );
    }
}

#[test]
fn identical_statements_cannot_identify_which_invoice_was_paid() {
    let a = Books::new();
    let b = Books::new();
    for (books, matched) in [(&a, "A"), (&b, "B")] {
        books.run(&format!(
            "2026-06-01 PK po V KIT 2
             2026-06-01 PW po V WHEEL 4
             2026-06-02 GK receive PK 2
             2026-06-02 GW receive PW 4
             2026-06-03 JOB order 2
             2026-06-03 MAT issue JOB 2
             2026-06-03 WORK labor JOB 2
             2026-06-04 FG finish JOB 2
             2026-06-05 X ship City 1
             2026-06-05 A invoice X 24100
             2026-06-06 Y ship City 1
             2026-06-06 B invoice Y 24100
             2026-06-08 IN cash City 24100
             2026-06-09 MATCH clear {matched} IN"
        ));
    }
    for report in ["balance", "income", "trial", "stock", "audit"] {
        assert_eq!(
            a.report("2026-06-09", report),
            b.report("2026-06-09", report),
            "{report}"
        );
    }
    for (books, open, paid) in [(&a, "B", "A"), (&b, "A", "B")] {
        assert_eq!(
            data_rows(&books.report("2026-06-09", "open")),
            BTreeSet::from([format!("{open}\t1100\tCity\t24100")])
        );
        let trace = books.command("trace", &["MATCH"]);
        assert!(trace.contains(&format!("\t{paid}\tinvoice\t")));
        assert!(!trace.contains(&format!("\t{open}\tinvoice\t")));
    }
}

#[test]
fn turnover_limit_rejects_only_the_first_excess_posting() {
    const DAY: &str = "2026-06-01";
    const BIKES: i64 = 500_000_000;
    const HIGH_PRICE: i64 = 1_000_000_000;
    let books = Books::new();
    // Every argument and per-document value is in range. The gross debit for
    // a batch excluding the invoice is receipt + issue + labor + finish + dispatch.
    let manufacture_and_ship = BIKES * (18_000 + 18_000 + 2_000 + 20_000 + 20_000);
    let mut events = String::new();
    for n in 1..=19 {
        for line in [
            format!("PK{n} po Metal KIT {BIKES}"),
            format!("PW{n} po Spoke WHEEL {}", 2 * BIKES),
            format!("GK{n} receive PK{n} {BIKES}"),
            format!("GW{n} receive PW{n} {}", 2 * BIKES),
            format!("J{n} order {BIKES}"),
            format!("M{n} issue J{n} {BIKES}"),
            format!("L{n} labor J{n} {BIKES}"),
            format!("F{n} finish J{n} {BIKES}"),
            format!("S{n} ship City {BIKES}"),
        ] {
            events.push_str(&format!(
                "{DAY} {line}
"
            ));
        }
        if n <= 18 {
            events.push_str(&format!(
                "{DAY} A{n} invoice S{n} {HIGH_PRICE}
"
            ));
        }
    }
    books.run(&events);
    let before = books.report(DAY, "all");
    let journal = books.report(DAY, "journal");
    let too_high = books.invoke(
        "post",
        &[DAY, "A19", "invoice", "S19", &HIGH_PRICE.to_string()],
    );
    assert!(
        !too_high.status.success(),
        "overflowing invoice was accepted"
    );
    assert_eq!(books.report(DAY, "all"), before);
    assert_eq!(books.report(DAY, "journal"), journal);
    assert!(!books.invoke("trace", &["A19"]).status.success());

    // The shipment still exists and the rejected invoice ID is reusable. Use the
    // last invoice and a small capital contribution to land *exactly* on the cap.
    let debits_to_date = 18 * (BIKES * HIGH_PRICE) + 19 * manufacture_and_ship;
    let headroom = i64::MAX - debits_to_date;
    let affordable_price = headroom / BIKES;
    let remainder = headroom % BIKES;
    books.command(
        "post",
        &[DAY, "A19", "invoice", "S19", &affordable_price.to_string()],
    );
    assert!(remainder > 0 && remainder < BIKES);
    books.command("post", &[DAY, "LAST", "capital", &remainder.to_string()]);
    let trial = numeric_rows::<4>(&books.report(DAY, "trial"), 0);
    assert_eq!(trial["TOTAL"][..2], [i64::MAX, i64::MAX]);
    let at_limit = books.report(DAY, "all");
    let one_yen = books.invoke("post", &[DAY, "EXCESS", "expense", "1"]);
    assert!(
        !one_yen.status.success(),
        "one yen above the cap was accepted"
    );
    assert_eq!(books.report(DAY, "all"), at_limit);
    assert!(!books.invoke("trace", &["EXCESS"]).status.success());
}

#[test]
fn partner_items_reconstruct_clearing_at_each_day_end() {
    let books = Books::new();
    books.run(
        "2026-01-01 A ar-invoice AO S-11 2026-01-01 2026-01-31 100
2026-01-01 S ap-invoice AO V-11 2026-01-01 2026-01-31 50
2026-01-02 P cash AO 90
2026-01-03 R residual A P
2026-01-04 Z reset R
2026-01-05 Q cash AO 10
2026-01-05 C clear A P Q
2026-01-05 T pay S
2026-01-06 Y reset C
2026-01-06 C2 clear A P Q",
    );
    for (day, open) in [
        ("2025-12-31", vec![]),
        ("2026-01-01", vec!["A", "S"]),
        ("2026-01-02", vec!["A", "P", "S"]),
        ("2026-01-03", vec!["R", "S"]),
        ("2026-01-04", vec!["A", "P", "S"]),
        ("2026-01-05", vec![]),
        ("2026-01-06", vec![]),
    ] {
        let report = books.report(day, "partner-items");
        let rows: BTreeMap<_, _> = report
            .lines()
            .skip(1)
            .map(|l| {
                let cols: Vec<_> = l.split('\t').collect();
                (cols[0], cols)
            })
            .collect();
        assert_eq!(rows.len(), report.lines().count() - 1);
        assert_eq!(
            rows.values()
                .filter(|r| r[7] == "open")
                .map(|r| r[0])
                .collect::<Vec<_>>(),
            open
        );
        let baseline = books.report(day, "open");
        assert_eq!(
            baseline
                .lines()
                .skip(1)
                .map(|l| l.split('\t').next().unwrap())
                .collect::<BTreeSet<_>>(),
            open.iter().copied().collect()
        );
        if day == "2026-01-03" {
            assert_eq!(&rows["A"][7..], &["cleared", "R", day, "", "", ""]);
            assert_eq!(rows["R"][6], "2026-01-31");
        }
        if day >= "2026-01-04" {
            assert_eq!(
                &rows["R"][7..],
                &["withdrawn", "", "", "Z", "2026-01-04", "R"]
            );
        }
        if day == "2026-01-06" {
            assert_eq!(&rows["A"][7..], &["cleared", "C2", day, "Y", day, "C"]);
            assert_eq!(&rows["S"][7..], &["cleared", "T", "2026-01-05", "", "", ""]);
        }
    }
}

#[test]
fn concurrent_approval_posts_one_journal_for_one_submission() {
    let books = Books::new();
    books.run(
        "2026-08-01 REV verify-submit MIKA REN 2026-08-01 SERVICE 2026-07-31 5100 D 600 1000 C 600",
    );
    let attempts = std::thread::scope(|scope| {
        let handles = ["A", "B"].map(|id| {
            scope
                .spawn(|| books.invoke("post", &["2026-08-01", id, "verify-approve", "REV", "REN"]))
        });
        handles.map(|handle| handle.join().unwrap())
    });
    assert_eq!(
        attempts.iter().filter(|out| out.status.success()).count(),
        1
    );
    let history = books.report("2026-08-01", "journal-verification");
    assert_eq!(history.lines().count(), 3);
    assert_eq!(
        history
            .lines()
            .filter(|line| line.contains("\tPosted\t"))
            .count(),
        1
    );
    assert!(
        books
            .report("2026-08-01", "trial")
            .contains("5100\tOperating expenses\t600\t0\t600\t0")
    );
}
