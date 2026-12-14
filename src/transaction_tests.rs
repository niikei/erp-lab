use super::{report, store};
use rusqlite::Connection;
use std::path::Path;

fn fresh() -> Connection {
    store::database(Path::new(":memory:"), true, false).unwrap()
}
fn post(db: &mut Connection, line: &str) -> anyhow::Result<bool> {
    store::post(db, &line.split_whitespace().collect::<Vec<_>>())
}
fn replay(db: &mut Connection, case: &str) {
    for line in case
        .lines()
        .filter(|s| !s.is_empty() && !s.starts_with('#'))
    {
        post(db, line).unwrap();
    }
}
fn open_report(db: &Connection, day: &str) -> String {
    report::run(db, day, "open").unwrap()
}

fn fresh_at(version: usize) -> Connection {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch("PRAGMA foreign_keys=ON").unwrap();
    db.execute_batch(include_str!("schema.sql")).unwrap();
    for upgrade in &store::UPGRADES[..version - 1] {
        db.execute_batch(upgrade).unwrap();
    }
    db
}

#[test]
fn source_journal_keeps_document_dates_and_negative_turnover_sides() {
    let mut db = fresh();
    store::initialize_company(&db, "H001").unwrap();
    replay(
        &mut db,
        "2026-10-31 FEE journal REM-61 2026-10-30 5100 D 300 1000 C 300\n2026-11-01 VOID negative-reverse FEE DUPLICATE",
    );
    let read = |query| super::api::read(&db, "/api/journal-entry", query);
    let entry = read("day=2026-10-31&id=FEE").unwrap();
    assert_eq!(entry["header"]["company"], "H001");
    assert_eq!(entry["header"]["number"], "0000000001");
    assert_eq!(entry["header"]["documentDate"], "2026-10-30");
    assert_eq!(entry["header"]["postingDate"], "2026-10-31");
    assert!(read("day=2026-10-31&id=VOID").is_err());
    let reversed = read("day=2026-11-01&id=VOID").unwrap();
    let rows = reversed["items"]["rows"].as_array().unwrap();
    assert_eq!(rows[0][1], "5100");
    assert_eq!(rows[0][3], "-300");
    assert_eq!(rows[0][4], "0");
    assert_eq!(rows[1][1], "1000");
    assert_eq!(rows[1][4], "-300");
    assert_eq!(rows[1][5], "300");
}

#[test]
fn partial_failure_restores_header_component_and_order_progress() {
    let mut db = fresh();
    replay(
        &mut db,
        "2026-04-01 P po A KIT 3\n2026-04-01 R receive P 3\n2026-04-01 J order 3",
    );
    let before = report::run(&db, "2026-04-01", "all").unwrap();
    assert!(post(&mut db, "2026-04-01 I issue J 3").is_err());
    assert_eq!(report::run(&db, "2026-04-01", "all").unwrap(), before);
    assert!(report::trace(&db, "I", "9999-12-31").is_err());
    replay(
        &mut db,
        "2026-04-01 W po A WHEEL 6\n2026-04-01 RW receive W 6\n2026-04-01 I issue J 3",
    );
    assert!(
        report::run(&db, "2026-04-01", "orders")
            .unwrap()
            .contains("J\t3\t3\t0\t0\t54000")
    );
}

#[test]
fn retries_closing_and_invalid_dates_are_atomic() {
    let mut db = fresh();
    assert!(post(&mut db, "2024-02-29 CAP capital 42").unwrap());
    assert!(post(&mut db, "2024-02-29 CZ close").unwrap());
    assert!(!post(&mut db, "2024-02-29 CAP capital 42").unwrap());
    for line in [
        "2024-02-29 CAP capital 43",
        "2024-02-29 A expense 1",
        "2024-02-28 B cash X 100",
        "2024-02-30 E expense 1",
        "2024-03-01 A close",
        "2024-03-01 X expense 0",
        "2024-03-01 X expense -1",
    ] {
        assert!(post(&mut db, line).is_err(), "{line}");
    }
    assert!(post(&mut db, "2024-03-01 A expense 1").unwrap());
    assert!(
        report::run(&db, "2024-02-29", "balance")
            .unwrap()
            .contains("asset\tBank\t42\n")
    );
}

#[test]
fn reset_then_reverse_then_repost_survives_historical_queries() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/month-one.erp"));
    replay(
        &mut db,
        include_str!("../cases/month-two.erp")
            .split("2026-05-07")
            .next()
            .unwrap(),
    );
    assert!(post(&mut db, "2026-05-07 X reverse RC-A").is_err());
    assert!(post(&mut db, "2026-05-07 X reset RES-A").is_err());
    let old = open_report(&db, "2026-05-06");
    replay(
        &mut db,
        "2026-05-07 UNDO-C reset CL-A\n2026-05-07 UNDO-R reset RES-A\n2026-05-07 X reverse RC-A\n2026-05-07 FIX cash ASTER 40000 AR-A\n2026-05-07 RIGHT clear AR-A FIX RC-A2",
    );
    assert!(post(&mut db, "2026-05-07 AGAIN reset RES-A").is_err());
    assert!(post(&mut db, "2026-05-07 TWICE reverse RC-A").is_err());
    assert_eq!(old, open_report(&db, "2026-05-06"));
    assert_eq!(old, open_report(&db, "2026-05-07"));
    report::run(&db, "2026-05-07", "audit").unwrap();
}

#[test]
fn same_customer_same_amount_different_due_date() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/month-one.erp"));
    replay(&mut db, include_str!("../cases/wrong-clearing.erp"));
    let before = report::run(&db, "2026-05-20", "aging").unwrap();
    assert!(before.contains("BIRCH\tAR-B\tAR-B\t2026-05-20\t0\t64000"));
    replay(&mut db, include_str!("../cases/reset-clearing.erp"));
    let after = report::run(&db, "2026-05-21", "aging").unwrap();
    assert!(after.contains("BIRCH\tAR-C\tAR-C\t2026-05-15\t6\t64000"));
    assert_eq!(before, report::run(&db, "2026-05-20", "aging").unwrap());
}

#[test]
fn disallow_duplicates_cross_partner_and_bad_reference() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/month-one.erp"));
    let unchanged = open_report(&db, "2026-05-01");
    for invalid in [
        "X clear AR-A RC-A RC-A",
        "X residual AR-B RC-A",
        "X residual AR-A AR-B",
        "X cash BIRCH 64000 AR-A",
        "X cash ASTER 0",
        "X clear AR-A RC-A",
        "X pay AR-B",
        "X bill FG 100",
        "X receive PK 1",
        "X ship Z 4",
    ] {
        assert!(
            post(&mut db, &format!("2026-05-01 {invalid}")).is_err(),
            "{invalid}"
        );
        assert!(report::trace(&db, "X", "9999-12-31").is_err());
        assert_eq!(open_report(&db, "2026-05-01"), unchanged);
    }
}

#[test]
fn version_twenty_ledgers_keep_factory_identity_and_document_numbers() {
    let mut db = fresh_at(20);
    post(&mut db, "2026-04-01 OLD capital 10000").unwrap();
    let mut upgraded = store::configure(db, true).unwrap();
    assert_eq!(store::company(&upgraded).unwrap(), "L001");
    assert!(!post(&mut upgraded, "2026-04-01 OLD capital 10000").unwrap());
    upgraded
        .execute_batch(include_str!("training.sql"))
        .unwrap();
    assert_eq!(
        upgraded
            .query_row(
                "SELECT BELNR FROM BKPF WHERE BUKRS='L001' AND LAB_ID='OLD'",
                [],
                |row| row.get::<_, String>(0)
            )
            .unwrap(),
        "0000000001"
    );
}

#[test]
fn company_identity_follows_the_ledger_through_posting_and_bank_import() {
    let mut db = fresh();
    assert_eq!(store::company(&db).unwrap(), "L001");
    assert!(store::initialize_company(&db, "LONG-CODE").is_err());
    store::initialize_company(&db, "H001").unwrap();
    post(
        &mut db,
        "2026-05-31 J journal HEAD 2026-05-30 5100 D 600 1000 C 600",
    )
    .unwrap();
    assert!(store::initialize_company(&db, "L001").is_err());
    store::initialize_company(&db, "H001").unwrap();
    db.execute_batch(include_str!("training.sql")).unwrap();
    let refs: (String, String, String) = db
        .query_row(
            "SELECT h.BUKRS,l.RBUKRS,v.party FROM BKPF h JOIN ACDOCA l ON l.LAB_ID=h.LAB_ID
       JOIN vouchers v ON v.doc=h.LAB_ID LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    assert_eq!(refs, ("H001".into(), "H001".into(), "H001".into()));
    let context = super::api::read(&db, "/api/context", "").unwrap();
    assert_eq!(context["company"], "H001");
    let cutover: serde_json::Value =
        serde_json::from_str(&super::cutover::extract(&mut db, "2026-05-31").unwrap()).unwrap();
    assert_eq!(cutover["company"], "H001");
    let xml = include_str!("../cases/bank-opening.xml");
    assert!(super::bank_file::import(&mut db, "2026-06-01", xml, true).is_err());
    let own = xml.replace("L001-JPY", "H001-JPY");
    super::bank_file::import(&mut db, "2026-06-01", &own, true).unwrap();
}

#[test]
fn bank_reconciliation_preserves_gross_facts_and_history() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/finance-desk.erp"));
    let june = report::run(&db, "2026-06-30", "bank").unwrap();
    assert_eq!(june.lines().count(), 1);
    assert!(
        report::run(&db, "2026-06-30", "balance")
            .unwrap()
            .contains("Bank\t281700\n")
    );
    assert!(post(&mut db, "2026-07-01 R reconcile ST-02 RECEIVED").is_err());
    assert!(post(&mut db, "2026-07-01 DUP bank-line B002 IN 29700").is_err());
    let evidence = |db: &Connection, day| report::run(db, day, "bank-evidence").unwrap();
    let june_evidence = evidence(&db, "2026-06-30");
    let paired: Vec<_> = june_evidence
        .lines()
        .filter(|row| row.ends_with("\tMATCH-02"))
        .collect();
    assert_eq!(paired.len(), 3); // one net statement and two gross book movements
    assert!(
        paired
            .iter()
            .any(|r| r.contains("\tbank\tST-02\tB002\t29700\t"))
    );
    post(&mut db, "2026-07-01 U unmatch MATCH-02").unwrap();
    assert!(!evidence(&db, "2026-07-01").contains("MATCH-02"));
    assert_eq!(june_evidence, evidence(&db, "2026-06-30"));
    assert!(post(&mut db, "2026-07-01 R reconcile ST-02 RECEIVED").is_err());
    let pending = report::run(&db, "2026-07-01", "bank").unwrap();
    assert!(pending.contains("bank\tST-02\tB002\t29700"));
    assert!(pending.contains("book\tBANK-FEE\t\t-300"));
    post(&mut db, "2026-07-01 R reconcile ST-02 BANK-FEE RECEIVED").unwrap();
    assert_eq!(june, report::run(&db, "2026-06-30", "bank").unwrap());
    assert_eq!(june, report::run(&db, "2026-07-01", "bank").unwrap());
    assert_eq!(
        evidence(&db, "2026-07-01")
            .lines()
            .filter(|r| r.ends_with("\tR"))
            .count(),
        3
    );
}

#[test]
fn invoice_dates_blocks_duplicates_and_journals() {
    let mut db = fresh();
    let case = include_str!("../cases/finance-desk.erp")
        .split("2026-06-05")
        .next()
        .unwrap();
    replay(&mut db, case);
    let list = report::run(&db, "2026-06-12", "paylist").unwrap();
    assert!(list.contains("AP82\tREPAIR\t2026-06-12\t48000\tblocked"));
    for line in [
        "2026-06-12 DUP ap-invoice REPAIR FX-82 2026-05-31 2026-06-12 48000",
        "2026-06-12 AS pay AP82",
        "2026-06-12 J journal X 2026-06-12 5100 D 50 1000 C 49",
        "2026-06-12 J journal X 2026-06-12 1100 D 50 1000 C 50",
    ] {
        assert!(post(&mut db, line).is_err(), "{line}");
    }
    replay(
        &mut db,
        "2026-06-13 OK release AP82 CHECKED\n2026-06-13 PAID pay AP82\n2026-06-13 J journal X 2026-06-12 5100 D 50 1000 C 50\n2026-06-13 REV reverse J",
    );
    assert_eq!(list, report::run(&db, "2026-06-12", "paylist").unwrap());
    assert_eq!(
        report::run(&db, "2026-06-13", "paylist")
            .unwrap()
            .lines()
            .count(),
        1
    );
    report::run(&db, "2026-06-13", "audit").unwrap();
}

#[test]
fn order_variance_waits_for_final_delivery_and_tracks_actual_wages() {
    for (actual, variance) in [(10000, 2000), (7400, -600), (8000, 0)] {
        let mut db = fresh();
        let case = include_str!("../cases/production-variance.erp")
            .replace("labor JOB 4 10000", &format!("labor JOB 4 {actual}"));
        let (first, _) = case.split_once("2026-07-08").unwrap();
        replay(&mut db, first);
        assert!(post(&mut db, "2026-07-07 VAR settle-order JOB").is_err());
        let day6 = report::run(&db, "2026-07-06", "orders").unwrap();
        assert!(day6.contains(&format!("JOB\t4\t4\t4\t3\t{}", 20000 + variance)));
        replay(&mut db, &case);
        assert_eq!(day6, report::run(&db, "2026-07-06", "orders").unwrap());
        let income = report::run(&db, "2026-07-09", "income").unwrap();
        assert!(income.contains(&format!("expense\tProduction variance\t{variance}\n")));
        assert!(
            report::run(&db, "2026-07-09", "orders")
                .unwrap()
                .contains("JOB\t4\t4\t4\t4\t0")
        );
        assert!(post(&mut db, "2026-07-10 AGAIN settle-order JOB").is_err());
        report::run(&db, "2026-07-09", "audit").unwrap();
    }
}

#[test]
fn foreign_currency_delta_then_payment_has_three_distinct_dates() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/foreign-currency.erp"));
    for (day, profit) in [
        ("2026-08-31", 150000),
        ("2026-09-30", -1000),
        ("2026-10-10", -500),
    ] {
        let income = report::run(&db, day, "income").unwrap();
        assert!(income.contains(&format!("Profit for the month\t{profit}\n")));
        report::run(&db, day, "audit").unwrap();
    }
    let exposure = report::run(&db, "2026-09-30", "fx").unwrap();
    assert!(exposure.contains("INV\tBLUE\t100000\t145000\t1490000\t149000\t4000"));
    assert_eq!(
        report::run(&db, "2026-10-10", "fx")
            .unwrap()
            .lines()
            .count(),
        1
    );
    assert!(
        report::run(&db, "2026-10-10", "balance")
            .unwrap()
            .contains("Bank\t148500")
    );
    assert!(post(&mut db, "2026-10-10 AGAIN fx-value INV 148").is_err());
}

#[test]
fn currency_rounding_and_invoice_namespace_are_explicit() {
    let mut db = fresh();
    post(
        &mut db,
        "2026-08-01 FX fx-invoice A IN-1 2026-08-01 2026-08-10 1 150",
    )
    .unwrap();
    assert!(open_report(&db, "2026-08-01").contains("FX\t1100\tA\t2"));
    for bad in [
        "R ar-invoice A IN-1 2026-08-01 2026-08-10 2",
        "Z fx-value FX 0",
        "Z fx-value FX 12.00001",
        "Z cash A 1 FX",
        "ZERO fx-invoice A TINY 2026-08-01 2026-08-10 1 49.9999",
    ] {
        assert!(post(&mut db, &format!("2026-08-01 {bad}")).is_err());
    }
    post(&mut db, "2026-08-01 CASH cash A 2").unwrap();
    assert!(post(&mut db, "2026-08-01 M clear FX CASH").is_err());
    post(&mut db, "2026-08-02 TINY fx-value FX 49.9999").unwrap();
    assert!(
        report::run(&db, "2026-08-02", "fx")
            .unwrap()
            .contains("499999\t0\t-2")
    );
    post(&mut db, "2026-08-03 TINY-IN fx-receipt FX 49.9999").unwrap();
    assert!(
        report::run(&db, "2026-08-03", "fx")
            .unwrap()
            .lines()
            .count()
            == 1
    );
}

#[test]
fn straight_line_rounding_keeps_salvage_and_disposal_removes_the_asset() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/equipment.erp"));
    for (day, charge, carrying) in [
        ("2026-08-31", 333, 688),
        ("2026-09-30", 334, 354),
        ("2026-10-31", 334, 20),
    ] {
        assert!(
            report::run(&db, day, "assets")
                .unwrap()
                .contains(&format!("\t{carrying}\tactive"))
        );
        assert!(
            report::run(&db, day, "income")
                .unwrap()
                .contains(&format!("Depreciation expense\t{charge}\n"))
        );
        report::run(&db, day, "audit").unwrap();
    }
    assert!(
        report::run(&db, "2026-11-04", "income")
            .unwrap()
            .contains("Profit for the month\t5\n")
    );
    assert!(
        report::run(&db, "2026-11-04", "assets")
            .unwrap()
            .contains("\t0\tdisposed")
    );
    assert!(post(&mut db, "2026-11-05 TWICE dispose METER 25").is_err());
    report::run(&db, "2026-11-04", "audit").unwrap();
}

#[test]
fn missed_depreciation_catches_up_at_month_end() {
    let mut db = fresh();
    post(
        &mut db,
        "2026-01-15 A acquire TOOL X B-1 2026-01-15 2026-02-15 1100 100 4 2026-02",
    )
    .unwrap();
    for invalid in [
        "2026-01-31 D depreciate TOOL",
        "2026-02-27 D depreciate TOOL",
        "2026-03-15 Z dispose TOOL 0",
    ] {
        assert!(post(&mut db, invalid).is_err());
    }
    post(&mut db, "2026-03-31 D depreciate TOOL").unwrap();
    assert!(
        report::run(&db, "2026-03-31", "income")
            .unwrap()
            .contains("Depreciation expense\t500")
    );
    post(&mut db, "2026-04-01 Z dispose TOOL 0").unwrap();
    assert!(
        report::run(&db, "2026-04-01", "income")
            .unwrap()
            .contains("Profit for the month\t-600")
    );
}

#[test]
fn closing_review_uses_only_evidence_available_at_key_date() {
    let mut db = fresh();
    replay(
        &mut db,
        "2026-01-01 A acquire TOOL S BILL 2026-01-01 2026-03-01 1200 0 12 2026-01\n2026-01-02 F fx-invoice C EXPORT 2026-01-02 2026-03-02 200 150\n2026-01-03 HOLD block A NO-ACCEPTANCE",
    );
    let before = report::run(&db, "2026-01-31", "close-review").unwrap();
    assert!(before.contains("100 JPY planned but not posted"));
    assert!(before.contains("No valuation rate"));
    assert!(before.contains("NO-ACCEPTANCE"));
    replay(
        &mut db,
        "2026-02-01 FIX depreciate TOOL\n2026-02-01 R release A CONFIRMED\n2026-02-02 VAL fx-value F 151",
    );
    assert_eq!(
        before,
        report::run(&db, "2026-01-31", "close-review").unwrap()
    );
    let later = report::run(&db, "2026-02-02", "close-review").unwrap();
    assert!(!later.contains("planned but not posted"));
    assert!(!later.contains("NO-ACCEPTANCE"));
}

#[test]
fn month_to_date_cash_bridge_uses_changes_instead_of_end_balances() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/month-one.erp"));
    replay(&mut db, include_str!("../cases/month-two.erp"));
    let april = report::run(&db, "2026-04-30", "cash-bridge").unwrap();
    assert!(april.contains("balance change\tTrade receivables\t-120000"));
    assert!(april.contains("balance change\tGR/IR clearing\t216000"));
    assert!(april.contains("change\tExplained bank movement\t310000\n"));
    let may = report::run(&db, "2026-05-31", "cash-bridge").unwrap();
    assert!(may.contains("opening\tBank at start of month\t310000\n"));
    assert!(may.contains("change\tExplained bank movement\t-97200\n"));
    assert!(may.contains("check\tUnexplained\t0\n"));
}

#[test]
fn price_credit_and_payment_discounts_are_distinct_and_dated() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/payment-differences.erp"));
    assert!(
        report::run(&db, "2026-09-03", "paylist")
            .unwrap()
            .contains("90000\tnot due\t\t100000\t10000")
    );
    assert!(
        report::run(&db, "2026-09-02", "paylist")
            .unwrap()
            .contains("100000\tnot due")
    );
    assert_eq!(
        report::run(&db, "2026-09-30", "open")
            .unwrap()
            .lines()
            .count(),
        1
    );
    assert!(
        report::run(&db, "2026-09-30", "balance")
            .unwrap()
            .contains("Bank\t161300")
    );
    assert!(
        report::run(&db, "2026-09-30", "income")
            .unwrap()
            .contains("Operating expenses\t88200")
    );
    assert!(
        report::run(&db, "2026-09-30", "income")
            .unwrap()
            .contains("Sales revenue\t49500")
    );
    assert!(
        report::trace(&db, "PAY", "9999-12-31")
            .unwrap()
            .contains("OFFER")
    );
}

#[test]
fn settlement_rejects_wrong_discount_window_or_unlisted_credit() {
    let mut db = fresh();
    replay(
        &mut db,
        include_str!("../cases/payment-differences.erp")
            .split("2026-09-11")
            .next()
            .unwrap(),
    );
    for line in [
        "2026-09-11 PAY pay BILL",
        "2026-09-11 BAD discount-pay BILL 88200",
        "2026-09-12 BAD discount-pay BILL 88200 CREDIT",
        "2026-09-22 BAD discount-pay BILL 89100 CREDIT",
        "2026-09-22 TOO credit-note BILL X 2026-09-20 90001",
    ] {
        assert!(post(&mut db, line).is_err(), "{line}");
    }
    post(
        &mut db,
        "2026-09-22 FULL credit-note BILL X 2026-09-20 90000",
    )
    .unwrap();
    post(&mut db, "2026-09-22 OFFSET pay BILL CREDIT FULL").unwrap();
    assert!(
        report::run(&db, "2026-09-22", "balance")
            .unwrap()
            .contains("Bank\t200000")
    );
    assert_eq!(open_report(&db, "2026-09-22").lines().count(), 1);
}

#[test]
fn a_referenced_partial_payment_cannot_be_received_twice_with_a_discount() {
    let mut db = fresh();
    replay(
        &mut db,
        "2026-02-01 AR ar-invoice A AB 2026-02-01 2026-03-01 5000\n2026-02-01 T terms AR 2026-02-01 10 200\n2026-02-02 RC cash A 1000 AR",
    );
    assert!(post(&mut db, "2026-02-02 BAD discount-receive AR 4900").is_err());
}

#[test]
fn dunning_proposals_preserve_same_day_evidence_and_notice_intervals() {
    let mut db = fresh();
    let scenario = include_str!("../cases/dunning.erp");
    let (before_receipt, after_receipt) = scenario.split_once("2026-04-09 BANK-IN").unwrap();
    replay(&mut db, before_receipt);
    let proposal = report::run(&db, "2026-04-09", "dunning-history").unwrap();
    assert!(proposal.contains("INV-A\t2026-04-02\t30000\t0\t0\twithin-grace"));
    let (receipt, rest) = after_receipt.split_once('\n').unwrap();
    post(&mut db, &format!("2026-04-09 BANK-IN{receipt}")).unwrap();
    assert!(post(&mut db, "2026-04-09 STALE dun-notice MORNING").is_err());
    assert!(report::trace(&db, "STALE", "2026-04-09").is_err());
    assert_eq!(
        report::run(&db, "2026-04-09", "dunning-history").unwrap(),
        proposal
    );
    replay(&mut db, rest);
    let rows = report::run(&db, "2026-05-11", "dunning-history").unwrap();
    for evidence in [
        "AFTERNOON\tTOWN\tINV-A\t2026-04-02\t30000\t10000\t1\treview-credit",
        "REST\t2026-04-02\t20000\t0\t1\teligible\t\t\tLETTER-1",
        "REST\t2026-04-02\t20000\t0\t2\tinterval\tLETTER-1",
        "REST\t2026-04-02\t20000\t0\t2\teligible\tLETTER-1\t\tLETTER-2",
        "REST\t2026-04-02\t20000\t0\t3\teligible\tLETTER-2\t\tLETTER-3",
        "INV-B\t2026-04-02\t8000\t0\t1\teligible\t\t\tLETTER-B",
    ] {
        assert!(rows.contains(evidence), "{evidence}");
    }
    assert!(
        report::trace(&db, "AFTERNOON", "2026-04-09")
            .unwrap()
            .contains("BANK-IN")
    );
    assert!(
        !report::run(&db, "2026-04-09", "dunning-history")
            .unwrap()
            .contains("LETTER-1")
    );
    assert!(!post(&mut db, "2026-04-10 LETTER-1 dun-notice FIRST").unwrap());
    let financial_lines: i64 = db
        .query_row(
            "SELECT count(*) FROM lines l JOIN documents d ON l.doc=d.id WHERE d.kind LIKE 'dun-%'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(financial_lines, 0);
}

#[test]
fn residual_inherits_dunning_block_and_unrelated_customers_do_not_stop_notices() {
    let mut db = fresh();
    replay(
        &mut db,
        "2026-03-01 A ar-invoice EAST S1 2026-03-01 2026-03-01 90
2026-03-01 F fx-invoice EAST US2 2026-03-01 2026-03-01 100 140
2026-03-01 B ap-invoice EAST P1 2026-03-01 2026-03-01 20
2026-03-08 H dun-block A CLAIM
2026-03-08 R cash EAST 40 A
2026-03-08 REST residual A R
2026-03-08 OTHER cash WEST 200
2026-03-08 HELD dun-propose EAST",
    );
    assert!(post(&mut db, "2026-03-08 X dun-notice HELD").is_err());
    assert!(post(&mut db, "2026-03-08 X dun-block B CLAIM").is_err());
    assert!(post(&mut db, "2026-03-08 X dun-propose WEST").is_err());
    let current = report::run(&db, "2026-03-08", "dunning").unwrap();
    assert!(current.contains("REST\tA\t2026-03-01\t50\t0\t7\t1\t\tH\titem-block"));
    assert!(current.contains("foreign-review"));
    replay(
        &mut db,
        "2026-03-08 RELEASE dun-release REST GOODS-OK
2026-03-08 P dun-propose EAST
2026-03-08 N dun-notice P",
    );
    assert!(post(&mut db, "2026-03-08 N2 dun-notice P").is_err());
    assert!(post(&mut db, "2026-03-09 OLD dun-notice P").is_err());
    assert_eq!(
        db.query_row("SELECT count(*) FROM dunning_notices", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        1
    );
}

#[test]
fn statement_version_uses_closing_balance_and_reclassifies_without_posting() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/bank-presentation.erp"));
    let dec = report::run(&db, "2026-12-31", "fsv").unwrap();
    assert!(dec.contains("L.OD\tBank overdraft\t20000\n"));
    assert!(dec.contains("SYS.PL\tProfit for the current fiscal year\t-120000\n"));
    assert!(dec.contains("SYS.A\tAssets\t0\n"));
    let jan = report::run(&db, "2027-01-04", "fsv").unwrap();
    assert!(jan.contains("A.CASH\tCash at bank\t30000\n"));
    assert!(jan.contains("L.OD\tBank overdraft\t0\n"));
    assert!(jan.contains("SYS.BF\tRetained earnings brought forward\t-120000\n"));
    assert!(jan.contains("SYS.PL\tProfit for the current fiscal year\t50000\n"));
    assert!(jan.contains("SYS.C\tLiabilities and equity\t30000\n"));
    let mapping = report::run(&db, "2026-12-31", "fsv-map").unwrap();
    assert!(mapping.contains("1000\tBank\t-20000\tA.CASH\tL.OD\tL.OD\n"));

    // A missing credit-side assignment is an error even when today's balance is debit.
    let mut version: serde_json::Value =
        serde_json::from_str(crate::statement::INDUSTRIAL).unwrap();
    version["items"]
        .as_array_mut()
        .unwrap()
        .retain(|row| row["id"] != "L.OD");
    let incomplete = version.to_string();
    let read = |map| {
        crate::statement::render(
            &db,
            "2027-01-04",
            crate::ledger::Ledger::Base,
            &incomplete,
            map,
        )
    };
    assert!(read(false).unwrap_err().to_string().contains("1000"));
    assert!(
        read(true)
            .unwrap()
            .contains("1000\tBank\t30000\tA.CASH\tUNASSIGNED\tA.CASH")
    );
    version["items"][0]["both"] = serde_json::json!(["1000"]);
    assert!(
        crate::statement::render(
            &db,
            "2027-01-04",
            crate::ledger::Ledger::Base,
            &version.to_string(),
            true
        )
        .unwrap_err()
        .to_string()
        .contains("multiple debit assignments")
    );
}

#[test]
fn selecting_an_extension_ledger_keeps_the_same_presentation_rules() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/management-ledger.erp"));
    let last = "2026-11-30";
    for ledger in [
        crate::ledger::Ledger::Base,
        crate::ledger::Ledger::Management,
    ] {
        let rows = report::run_in(&db, last, "fsv", ledger).unwrap();
        let expected = if ledger == crate::ledger::Ledger::Base {
            40000
        } else {
            32500
        };
        assert!(rows.contains(&format!(
            "SYS.PL\tProfit for the current fiscal year\t{expected}\n"
        )));
    }
}

#[test]
fn comparing_statements_preserves_presentation_signs_and_evaluates_each_ledger() {
    use crate::ledger::Ledger::{Base, Management};
    use crate::statement::compare;
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/bank-presentation.erp"));
    let closing = "2026-12-31";
    let current = "2027-01-04";
    let comparison = compare(&db, current, Base, closing, Base).unwrap();
    for expected in [
        "A.CASH\tCash at bank\t30000\t0\t30000",
        "L.OD\tBank overdraft\t0\t20000\t-20000",
        "SYS.PL\tProfit for the current fiscal year\t50000\t-120000\t170000",
        "SYS.BF\tRetained earnings brought forward\t-120000\t0\t-120000",
    ] {
        assert!(comparison.contains(expected), "{expected}");
    }
    let previous = compare(&db, current, Base, "2027-01-03", Base).unwrap();
    assert!(previous.contains("SYS.A\tAssets\t30000\t50000\t-20000"));
    assert!(compare(&db, current, Base, "2027-02-29", Base).is_err());
    let mut mg = fresh();
    replay(&mut mg, include_str!("../cases/management-ledger.erp"));
    let day = "2026-11-30";
    let cross = compare(&mg, day, Management, day, Base).unwrap();
    assert!(cross.contains("SYS.PL\tProfit for the current fiscal year\t32500\t40000\t-7500"));
    let same = compare(&mg, day, Management, day, Management).unwrap();
    assert!(same.lines().skip(1).all(|row| row.ends_with("\t0")));
}

#[test]
fn payment_run_selects_due_items_and_discounts_and_links_each_settlement() {
    let mut db = fresh();
    let scenario = include_str!("../cases/payment-run.erp");
    let (setup, tail) = scenario.split_once("2026-04-10 RUN pay-run PLAN").unwrap();
    replay(&mut db, setup);
    let before = open_report(&db, "2026-04-10");
    let draft = store::simulate(&mut db, &["2026-04-10", "RUN", "pay-run", "PLAN"]).unwrap();
    assert!(
        draft
            .payments
            .contains("B-EARLY\t2026-05-01\t100000\t10000\t1800\tdiscount-expires\t88200")
    );
    assert!(
        draft
            .payments
            .contains("E-ZERO\t2026-04-15\t2000\t2000\t0\tcredit-offset\t0")
    );
    assert!(draft.entries.contains("RUN.2\tdiscount-pay"));
    assert!(draft.clearing.contains("ZERO-CN"));
    assert_eq!(open_report(&db, "2026-04-10"), before);
    assert!(report::trace(&db, "RUN.1", "9999-12-31").is_err());
    assert!(post(&mut db, "2026-04-10 RUN pay-run PLAN").unwrap());
    assert!(!post(&mut db, "2026-04-10 RUN pay-run PLAN").unwrap());
    replay(&mut db, tail);
    assert!(
        report::run(&db, "2026-04-10", "balance")
            .unwrap()
            .contains("asset\tBank\t181800\n")
    );
    assert!(
        report::run(&db, "2026-04-30", "balance")
            .unwrap()
            .contains("asset\tBank\t119800\n")
    );
    assert_eq!(
        open_report(&db, "2026-04-30"),
        "doc\taccount\tparty\tamount\nOTHER\t2000\tPINE\t-4000\n"
    );
    let history = report::run(&db, "2026-04-10", "payment-history").unwrap();
    assert!(
        history
            .lines()
            .any(|l| l.contains("C-HOLD") && l.contains("blocked") && l.contains("HOLD"))
    );
    assert!(
        history
            .lines()
            .any(|l| l.contains("D-NEXT") && l.contains("wait"))
    );
    assert!(!history.contains("PLAN2"));
    assert!(
        !report::run(&db, "2026-04-11", "bank")
            .unwrap()
            .contains("RUN.")
    );
    assert!(
        report::trace(&db, "RUN.2", "9999-12-31")
            .unwrap()
            .contains("CN\tcredit-note")
    );
    assert!(!post(&mut db, "2026-04-10 RUN pay-run PLAN").unwrap());
}

#[test]
fn stale_payment_proposal_and_second_child_collision_roll_back_the_batch() {
    let mut db = fresh();
    let scenario = include_str!("../cases/payment-run.erp");
    replay(
        &mut db,
        scenario
            .split_once("2026-04-10 RUN pay-run PLAN")
            .unwrap()
            .0,
    );
    post(&mut db, "2026-04-10 LATE block A-DUE Need-proof").unwrap();
    assert!(
        post(&mut db, "2026-04-10 NO pay-run PLAN")
            .unwrap_err()
            .to_string()
            .contains("stale")
    );
    assert!(report::trace(&db, "NO", "9999-12-31").is_err());
    post(&mut db, "2026-04-10 CLEAR release A-DUE Proof-received").unwrap();
    post(&mut db, "2026-04-10 PLAN-B pay-propose RIM 2026-04-20").unwrap();
    post(&mut db, "2026-04-10 BAD.2 expense 50").unwrap();
    let before = open_report(&db, "2026-04-10");
    assert!(post(&mut db, "2026-04-10 BAD pay-run PLAN-B").is_err());
    assert_eq!(before, open_report(&db, "2026-04-10"));
    assert!(report::trace(&db, "BAD.1", "9999-12-31").is_err());
    assert!(report::trace(&db, "BAD", "9999-12-31").is_err());
    post(&mut db, "2026-04-10 GOOD pay-run PLAN-B").unwrap();
    assert!(post(&mut db, "2026-04-10 AGAIN pay-run PLAN-B").is_err());
    assert!(
        post(&mut db, "2026-04-11 TOMORROW pay-run PLAN")
            .unwrap_err()
            .to_string()
            .contains("payment date")
    );
}

#[test]
fn proposal_retains_automatic_invoice_block_and_accepts_a_long_run_id() {
    let mut db = fresh();
    replay(
        &mut db,
        include_str!("../cases/partial-invoices.erp")
            .split_once("2026-08-03 AP-82")
            .unwrap()
            .0,
    );
    post(&mut db, "2026-08-02 PLAN pay-propose RIMWORKS 2026-08-10").unwrap();
    let snapshot = report::run(&db, "2026-08-02", "payment-history").unwrap();
    assert!(
        snapshot
            .lines()
            .any(|row| row.contains("AP-81") && row.contains("blocked"))
    );
    let id = "X".repeat(64);
    assert!(post(&mut db, &format!("2026-08-02 {id} pay-run PLAN")).unwrap());
    let trace = report::trace(&db, &id, "2026-08-02").unwrap();
    assert!(trace.contains("AP-71") && trace.contains("PAY."));
}

#[test]
fn booked_bank_file_is_dated_evidence_with_exact_yen_and_idempotent_delivery() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/bank-file-books.erp"));
    let opening = include_str!("../cases/bank-opening.xml");
    let current = include_str!("../cases/bank-day.xml");
    let start = crate::bank_file::import(&mut db, "2026-06-03", opening, true).unwrap();
    assert!(start.detail.contains("REF-CAP-601"));
    let balance = report::run(&db, "2026-06-04", "balance").unwrap();
    let preview = crate::bank_file::import(&mut db, "2026-06-04", current, false).unwrap();
    assert_eq!(preview.status, "preview");
    assert!(
        preview
            .detail
            .contains("2026-06-02\t2026-06-03\tREF-RECEIPT-610\t30000")
    );
    assert!(report::trace(&db, &preview.document, "2026-06-04").is_err());
    let mut journal = fresh();
    replay(&mut journal, &start.event);
    replay(&mut journal, &preview.event);
    assert_eq!(
        crate::bank_file::import(&mut journal, "2026-07-01", current, false)
            .unwrap()
            .event,
        preview.event
    );

    assert_eq!(
        crate::bank_file::import(&mut db, "2026-06-04", current, true)
            .unwrap()
            .status,
        "imported"
    );
    assert_eq!(balance, report::run(&db, "2026-06-04", "balance").unwrap());
    assert!(
        !report::run(&db, "2026-06-03", "bank-files")
            .unwrap()
            .contains("REF-RECEIPT-610")
    );
    for line in [
        "2026-06-04 M1 reconcile BS-2026-06-01-62.1 OPEN",
        "2026-06-04 M2 reconcile BS-2026-06-03-63.1 RECEIPT",
        "2026-06-04 M3 reconcile BS-2026-06-03-63.2 FEE",
        "2026-06-30 JUN close",
    ] {
        post(&mut db, line).unwrap();
    }
    assert_eq!(
        report::run(&db, "2026-06-30", "bank")
            .unwrap()
            .lines()
            .count(),
        1
    );
    let rewrapped = current.replace("LAB-MAIL-63", "REDELIVERY");
    assert_eq!(
        crate::bank_file::import(&mut db, "2026-07-01", &rewrapped, true)
            .unwrap()
            .status,
        "already imported"
    );
    assert!(
        crate::bank_file::import(
            &mut db,
            "2026-07-01",
            &current.replace("REF-FEE-611", "CHANGED"),
            true
        )
        .is_err()
    );
    let mut stm = db
        .prepare("SELECT day,id,kind,arguments FROM documents ORDER BY seq")
        .unwrap();
    let export = stm
        .query_map([], |r| {
            Ok(format!(
                "{} {} {} {}",
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?
            ))
        })
        .unwrap()
        .collect::<rusqlite::Result<Vec<_>>>()
        .unwrap();
    let mut restored = fresh();
    replay(&mut restored, &export.join("\n"));
    assert_eq!(
        report::run(&db, "2026-06-30", "bank-files").unwrap(),
        report::run(&restored, "2026-06-30", "bank-files").unwrap()
    );
}

#[test]
fn bank_statement_gaps_bad_balances_or_duplicate_refs_leave_no_rows() {
    let mut db = fresh();
    crate::bank_file::import(
        &mut db,
        "2026-06-03",
        include_str!("../cases/bank-opening.xml"),
        true,
    )
    .unwrap();
    let file = include_str!("../cases/bank-day.xml");
    for (from, to) in [
        (">63<", ">65<"),
        (">129700<", ">129800<"),
        ("L001-JPY", "L002-JPY"),
        ("30000.00", "30000.50"),
        ("REF-FEE-611", "REF-RECEIPT-610"),
        ("Ccy=\"JPY\"", "Ccy=\"USD\""),
        ("<Cd>BOOK</Cd>", "<Cd>PDNG</Cd>"),
        ("camt.053.001.08", "camt.053.001.02"),
    ] {
        assert!(
            crate::bank_file::import(&mut db, "2026-06-04", &file.replace(from, to), true).is_err(),
            "{from}"
        );
    }
    let broken = file
        .replace(">100000<", ">100100<")
        .replace(">129700<", ">129800<");
    assert!(crate::bank_file::import(&mut db, "2026-06-04", &broken, true).is_err());
    // The colliding reference is the *second* entry. Its failure must undo the first entry too.
    post(&mut db, "2026-06-04 MANUAL bank-line REF-FEE-611 OUT 300").unwrap();
    assert!(crate::bank_file::import(&mut db, "2026-06-04", file, true).is_err());
    assert!(report::trace(&db, "BS-2026-06-03-63.1", "2026-06-04").is_err());
    assert_eq!(
        db.query_row("SELECT count(*) FROM bank_statements", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        1
    );
}

#[test]
fn distribution_preserves_expense_and_historical_assignments() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/plant-services.erp"));
    db.execute_batch(include_str!("training.sql")).unwrap();
    let mut items = db.prepare(
        "SELECT LAB_ID,HSL FROM ACDOCA WHERE RACCT='5100' AND RCNTR='ASSY' AND SCNTR='UTIL' ORDER BY BUDAT"
    ).unwrap();
    let rows = items
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<Vec<_>>>()
        .unwrap();
    assert_eq!(
        rows,
        [
            ("EST".into(), 6667),
            ("UNDO".into(), -6667),
            ("METER".into(), 5000)
        ]
    );
    drop(items);
    let direct: i64 = db
        .query_row(
            "SELECT count(*) FROM ACDOCA WHERE LAB_ID='POWER' AND SCNTR IS NULL",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(direct, 3);
    for (day, expected) in [
        ("25", [6667, 3334, 900, 0]),
        ("29", [0, 0, 900, 10001]),
        ("30", [5000, 3334, 2567, 0]),
    ] {
        let day = format!("2026-07-{day}");
        let report = report::run(&db, &day, "center-actuals").unwrap();
        for (center, value) in ["ASSY", "FINISH", "PACK", "UTIL"].into_iter().zip(expected) {
            assert!(
                report.contains(&format!("5100\t{center}\t{value}\t{value}\n")),
                "{report}"
            );
        }
        assert!(report.contains("UNASSIGNED\t300\t300"));
        assert!(
            report::run(&db, &day, "income")
                .unwrap()
                .contains("Profit for the month\t-11201")
        );
        assert!(
            report::run(&db, &day, "balance")
                .unwrap()
                .contains("Bank\t88799")
        );
    }
    let old = report::run(&db, "2026-07-25", "distribution").unwrap();
    assert!(!old.contains("UNDO"));
    assert!(
        !post(
            &mut db,
            "2026-07-30 METER distribute POWER 1 ASSY 3 FINISH 2 PACK 1"
        )
        .unwrap()
    );
    assert!(post(&mut db, "2026-08-01 R reverse POWER").is_err());
    post(&mut db, "2026-08-01 MREV reverse METER").unwrap();
    post(&mut db, "2026-08-02 R reverse POWER").unwrap();
    assert!(post(&mut db, "2026-08-02 AGAIN distribute POWER 1 ASSY 2 PACK 1").is_err());
    assert_eq!(report::run(&db, "2026-07-25", "distribution").unwrap(), old);
    let after = report::run(&db, "2026-08-02", "center-actuals").unwrap();
    assert!(after.contains("PACK\t-2567\t0\n") && after.contains("UNASSIGNED\t0\t300\n"));
}

#[test]
fn distribution_rounds_even_one_yen_without_a_zero_journal_line() {
    let mut db = fresh();
    post(
        &mut db,
        "2026-07-01 T journal T 2026-07-01 5100.UTIL D 1 1000 C 1",
    )
    .unwrap();
    for event in [
        "2026-07-02 X journal X 2026-07-02 1000.UTIL D 1 3000 C 1",
        "2026-07-02 X journal X 2026-07-02 5100.NOPE D 1 1000 C 1",
        "2026-07-02 X distribute T 2 ASSY 2 PACK 1",
        "2026-07-02 X distribute T 1 PACK 1 PACK 2",
        "2026-07-02 X distribute T 1 ASSY 1 UTIL 2",
        "2026-07-02 X distribute T 1 PACK 1 NOPE 1",
        "2026-07-02 X distribute T 1 PACK 1 FINISH 0",
    ] {
        assert!(post(&mut db, event).is_err(), "{event}");
        assert!(report::trace(&db, "X", "2026-07-02").is_err());
    }
    let event = "2026-07-02 RUN distribute T 1 PACK 1 FINISH 1 ASSY 1";
    let preview = store::simulate(&mut db, &event.split_whitespace().collect::<Vec<_>>()).unwrap();
    assert!(preview.centers.contains("5100\tASSY\t1") && preview.centers.lines().count() == 3);
    assert!(report::trace(&db, "RUN", "2026-07-02").is_err());
    post(&mut db, event).unwrap();
    assert!(post(&mut db, "2026-07-02 DUP distribute T 1 PACK 1 ASSY 1").is_err());
    assert!(
        report::run(&db, "2026-07-02", "distribution")
            .unwrap()
            .contains("UTIL\tPACK\t1\t0")
    );
    assert_eq!(
        report::run(&db, "2026-07-02", "center-lines")
            .unwrap()
            .lines()
            .count(),
        4
    );
}

#[test]
fn payment_candidates_preserve_ties_and_the_receipts_original_reference() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/cash-matching.erp"));
    let matches = |db: &Connection, day: &str| report::run(db, day, "cash-matches").unwrap();
    let early = matches(&db, "2026-08-03");
    assert_eq!(
        early
            .lines()
            .filter(|s| s.ends_with("2\t2\tseveral-invoices"))
            .count(),
        4
    );
    assert_eq!(
        early
            .lines()
            .filter(|s| s.ends_with("1\t2\tcompeting-receipts"))
            .count(),
        2
    );
    assert!(early.contains("AO-IN-3\t18000\tA-103\t18000\tA-103\t1\t1\treference-and-amount"));
    assert!(early.contains("K-IN\t64000\t\t\tK-307\t1\t1\tamount-only"));
    assert!(early.contains("S-IN\t8000\tS-501\t8200\t\t0\t0\treference-difference"));
    assert!(!matches(&db, "2026-08-05").contains("AO-IN-1"));
    // Clear the invoice using the first receipt. Its competitor must never be
    // assigned to an unrelated invoice, even after one for the same amount arrives.
    post(&mut db, "2026-08-06 Y-DONE clear Y-204 Y-IN-1").unwrap();
    post(
        &mut db,
        "2026-08-06 Y-NEW ar-invoice YUZU NEW 2026-08-06 2026-08-31 12000",
    )
    .unwrap();
    post(&mut db, "2026-08-06 Y-SMALL cash YUZU 11000").unwrap();
    let late = matches(&db, "2026-08-06");
    assert!(late.contains("Y-IN-2\t12000\tY-204\t\t\t0\t0\treference-not-open"));
    assert!(late.contains("Y-SMALL\t11000\t\t\t\t0\t0\tno-exact-amount"));
    assert_eq!(matches(&db, "2026-08-03"), early);
    // Reset makes both sides candidates again on its own posting date.
    post(&mut db, "2026-08-07 Y-UNDO reset Y-DONE").unwrap();
    assert_eq!(
        matches(&db, "2026-08-07")
            .lines()
            .filter(|s| s.ends_with("1\t2\tcompeting-receipts"))
            .count(),
        2
    );
}

#[test]
fn negative_reversal_reduces_original_turnover_even_in_the_following_fiscal_year() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/negative-posting.erp"));
    for ledger in [
        crate::ledger::Ledger::Base,
        crate::ledger::Ledger::Management,
    ] {
        let fiscal = |date| report::run_in(&db, date, "fiscal", ledger).unwrap();
        assert!(fiscal("2026-12-31").contains("5100\tOperating expenses\t0\t4800\t0\t4800"));
        assert!(fiscal("2027-01-31").contains("5100\tOperating expenses\t0\t-2400\t2400\t-4800"));
        assert!(fiscal("2027-01-31").contains("1000\tBank\t45200\t2400\t-2400\t50000"));
        let periods = |day, code| report::account_periods(&db, day, code, ledger).unwrap();
        let december = periods("2026-12-31", "1000");
        assert_eq!(december.lines().count(), 13);
        assert!(december.ends_with("2026-12\t0\t50000\t4800\t45200\n"));
        assert!(periods("2027-01-01", "1000").ends_with("2027-01\t45200\t0\t0\t45200\n"));
        assert!(periods("2027-01-02", "5100").ends_with("2027-01\t0\t-2400\t2400\t-4800\n"));
        let items = |day, period| report::account_period_items(&db, day, "5100", ledger, period);
        assert_eq!(items("2027-01-01", "2027-01").unwrap().lines().count(), 1);
        assert_eq!(items("2027-01-02", "2027-01").unwrap().lines().count(), 3);
        assert!(items("2027-01-02", "2026-12").is_err());
        assert!(items("2027-01-02", "2027-02").is_err());
        assert!(report::account_periods(&db, "2027-01-02", "9999", ledger).is_err());
        let trial = report::run_in(&db, "2027-01-31", "trial", ledger).unwrap();
        assert!(trial.contains("5100\tOperating expenses\t2400\t2400\t0\t0"));
        let lines = report::run_in(&db, "2027-01-31", "posting-figures", ledger).unwrap();
        assert!(lines.contains("NEG\tnegative-reverse\t1\t5100\t-2400\t0\t-2400"));
        assert!(lines.contains("NEG\tnegative-reverse\t2\t1000\t0\t-2400\t2400"));
    }
    assert!(!post(&mut db, "2027-01-02 NEG negative-reverse DUP-B DUPLICATE").unwrap());
    assert!(post(&mut db, "2027-02-01 AGAIN reverse DUP-B").is_err());
    post(
        &mut db,
        "2027-02-01 INV ar-invoice M NEW 2027-02-01 2027-02-05 77",
    )
    .unwrap();
    assert!(post(&mut db, "2027-02-02 IGNORED negative-reverse INV DUPLICATE").is_err());
    assert!(post(&mut db, "2027-02-02 INVALID negative-reverse CAP UNKNOWN").is_err());
    assert!(report::trace(&db, "INVALID", "2027-02-02").is_err());
    assert_eq!(
        report::run(&db, "2027-01-31", "center-actuals")
            .unwrap()
            .lines()
            .find(|s| s.starts_with("5100\tPACK\t"))
            .unwrap()
            .split('\t')
            .next_back(),
        Some("0")
    );
}

#[test]
fn requested_and_direct_supplier_advances_reconcile_to_cash_and_remain_distinct_from_price_credits()
{
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/supplier-advance.erp"));
    let report = |name, day| report::run(&db, day, name).unwrap();
    assert!(report("advance-requests", "2026-09-01").contains("30000\t0\t30000"));
    assert!(report("advance-requests", "2026-09-03").contains("30000\t20000\t10000"));
    assert!(report("advance-requests", "2026-09-22").contains("30000\t30000\t0"));
    assert!(
        report("advances", "2026-09-15")
            .contains("DP1\tMETAL\tFIXTURE-9\tREQ\t20000\t15000\t0\t5000")
    );
    assert!(
        report("advances", "2026-09-22")
            .contains("DP1\tMETAL\tFIXTURE-9\tREQ\t20000\t15000\t5000\t0")
    );
    assert!(report("audit", "2026-09-22").contains("Supplier down payments\t5000\t5000"));
    let balance = |account: &str| {
        db.query_row(
            "SELECT sum(amount) FROM lines WHERE account=?",
            [account],
            |r| r.get::<_, i64>(0),
        )
        .unwrap()
    };
    assert_eq!(
        (
            balance("1000"),
            balance("1150"),
            balance("2000"),
            balance("5100")
        ),
        (50000, 5000, 0, 45000)
    );
    let lines: i64 = db
        .query_row("SELECT count(*) FROM lines WHERE doc='REQ'", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(lines, 0);
    assert_eq!(open_report(&db, "2026-09-22").lines().count(), 1);
    let args = ["2026-10-01", "PREVIEW", "advance-refund", "DIRECT", "1000"];
    let sim = store::simulate(&mut db, &args).unwrap();
    assert!(sim.entries.contains("1150"));
    assert!(sim.advances.contains("5000\t0\t1000\t4000"));
    assert!(report::trace(&db, "PREVIEW", "2026-10-01").is_err());
}

#[test]
fn advance_caps_overlap_with_credits_and_stale_proposals_reject_without_writes() {
    let mut db = fresh();
    replay(
        &mut db,
        "2026-01-01 R advance-request A BOOK 2026-02-01 200\n2026-01-01 D advance-pay R 150\n2026-01-01 I ap-invoice A INV 2026-01-01 2026-01-01 100\n2026-01-01 B ap-invoice B INV 2026-01-01 2026-01-01 200\n2026-01-01 P pay-propose A 2026-03-31\n2026-01-01 C credit-note I CUT 2026-01-01 20\n2026-01-01 U advance-apply D I 75",
    );
    for line in [
        "R1 advance-pay R 51",
        "WRONG advance-apply D B 20",
        "TOOMUCH advance-apply D I 6",
        "TWICE credit-note I EXTRA 2026-01-01 6",
        "OVER advance-refund D 76",
        "OLD pay-run P",
        "MISSED pay I C",
    ] {
        assert!(
            post(&mut db, &format!("2026-01-01 {line}")).is_err(),
            "{line}"
        );
        assert!(report::trace(&db, line.split_whitespace().next().unwrap(), "2026-01-01").is_err());
    }
    replay(
        &mut db,
        "2026-01-01 LAST advance-apply D I 5\n2026-01-01 ZERO pay I U LAST C\n2026-01-01 BACK advance-refund D 70",
    );
    assert_eq!(
        db.query_row("SELECT count(*) FROM lines WHERE doc='ZERO'", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert!(
        report::run(&db, "2026-01-01", "audit")
            .unwrap()
            .contains("Supplier down payments\t0\t0")
    );
}

#[test]
fn same_pool_instruction_is_one_loan_per_company_and_cannot_be_rebooked() {
    let mut plant = fresh();
    let mut parent = fresh();
    let lend = "2026-10-31 S pool-lend HQ SW-31 80000";
    let borrow = "2026-10-31 H pool-borrow PLANT SW-31 80000";
    assert!(post(&mut plant, lend).unwrap());
    assert!(!post(&mut plant, lend).unwrap());
    assert!(post(&mut parent, borrow).unwrap());
    assert!(post(&mut plant, "2026-10-31 AGAIN pool-lend OTHER SW-31 80000").is_err());
    assert!(post(&mut parent, "2026-10-31 INVALID pool-borrow PLANT SW-32 0").is_err());
    for (db, account, signed) in [(&plant, "1160", 80000_i64), (&parent, "2160", -80000)] {
        let balance = |code| {
            db.query_row(
                "SELECT sum(amount) FROM lines WHERE account=?1",
                [code],
                |r| r.get::<_, i64>(0),
            )
            .unwrap()
        };
        assert_eq!(balance(account), signed);
        assert_eq!(balance("1000"), -signed);
        assert_eq!(
            db.query_row("SELECT count(*) FROM documents", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
}

#[test]
fn concentration_uses_available_funds_on_the_key_date_and_preserves_large_yen() {
    let mut plant = fresh();
    let mut header = fresh();
    store::initialize_company(&header, "H001").unwrap();
    post(&mut plant, "2026-10-30 FEE expense 20").unwrap();
    post(&mut header, "2026-10-31 OPEN capital 40").unwrap();
    let plan =
        |day, target| super::concentration(&plant, &header, day, "both", target, "0", "0").unwrap();
    assert_eq!(plan("2026-10-30", "0")["reason"], "no-funds");
    let zero = plan("2026-10-31", "0");
    assert_eq!(zero["signed_jpy"], "-20");
    assert_eq!(zero["plant"]["after"], "0");
    assert_eq!(zero["header"]["after"], "20");
    let huge = plan("2026-10-31", "9007199254740993");
    assert_eq!(huge["gap_after_jpy"], "-9007199254740973");
    assert_eq!(huge["header"]["after"], "0");
    assert!(super::concentration(&plant, &plant, "2026-10-31", "both", "0", "0", "0").is_err());
}

#[test]
fn pool_returns_consume_only_the_selected_original_principal_as_of_the_key_date() {
    for (opening, returning, wrong) in [
        ("pool-lend", "pool-collect", "pool-repay"),
        ("pool-borrow", "pool-repay", "pool-collect"),
    ] {
        let mut db = fresh();
        for id in ["A", "B"] {
            assert!(
                post(
                    &mut db,
                    &format!("2026-10-31 {id} {opening} OTHER SW-{id} 80000")
                )
                .unwrap()
            );
        }
        assert!(post(&mut db, &format!("2026-11-01 X {wrong} A REF 1")).is_err());
        assert!(post(&mut db, &format!("2026-11-01 P {returning} A RET-1 35000")).unwrap());
        assert!(!post(&mut db, &format!("2026-11-01 P {returning} A RET-1 35000")).unwrap());
        assert!(
            post(
                &mut db,
                &format!("2026-11-01 DUP {returning} B RET-1 35000")
            )
            .is_err()
        );
        assert!(post(&mut db, &format!("2026-11-01 X {returning} A RET-2 45001")).is_err());
        let register = report::run(&db, "2026-11-01", "pool-loans").unwrap();
        assert!(register.contains(&format!("A	{opening}	OTHER	SW-A	80000	35000	45000")));
        assert!(register.contains(&format!("B	{opening}	OTHER	SW-B	80000	0	80000")));
        assert!(post(&mut db, &format!("2026-11-02 F {returning} A RET-2 45000")).unwrap());
        assert!(post(&mut db, &format!("2026-11-02 X {returning} A RET-3 1")).is_err());
        assert_eq!(
            register,
            report::run(&db, "2026-11-01", "pool-loans").unwrap()
        );
        assert!(
            report::run(&db, "2026-10-31", "pool-loans")
                .unwrap()
                .contains("SW-A	80000	0	80000")
        );
        assert!(
            report::run(&db, "2026-11-02", "pool-loans")
                .unwrap()
                .contains("SW-A	80000	80000	0")
        );
    }
}

#[test]
fn bank_transaction_references_preserve_batch_ordinal_and_old_replays() {
    let xml = include_str!("../cases/treasury/transfer-L001.xml");
    let grouped = xml.replace("<EndToEndId>TOP-1102</EndToEndId></Refs></TxDtls>",
        "<EndToEndId>工場 / A #7</EndToEndId></Refs></TxDtls><TxDtls/><TxDtls><Refs><EndToEndId>NOTPROVIDED</EndToEndId></Refs></TxDtls>");
    let mut db = fresh();
    let preview = crate::bank_file::import(&mut db, "2026-11-02", &grouped, false).unwrap();
    let count = |db: &Connection| {
        db.query_row("SELECT count(*) FROM bank_transaction_refs", [], |r| {
            r.get::<_, i64>(0)
        })
        .unwrap()
    };
    assert_eq!(count(&db), 0);
    assert!(
        preview
            .detail
            .contains(r#"["工場 / A #7",null,"NOTPROVIDED"]"#)
    );
    replay(&mut db, &preview.event);
    assert_eq!(count(&db), 4);
    assert_eq!(
        crate::bank_file::import(&mut db, "2026-12-01", &grouped, true)
            .unwrap()
            .status,
        "already imported"
    );
    assert!(crate::bank_file::import(&mut db, "2026-12-01", xml, true).is_err());
    assert_eq!(count(&db), 4);
    let bad = xml.replace("TOP-1101", &"A".repeat(36));
    assert!(crate::bank_file::import(&mut fresh(), "2026-11-02", &bad, true).is_err());

    let mut legacy = fresh_at(22);
    let original = include_str!("../cases/treasury/sweep-L001.xml");
    let event = crate::bank_file::import(&mut legacy, "2026-11-01", original, true)
        .unwrap()
        .event;
    assert!(!event.contains("TXREFS"));
    legacy
        .execute_batch("DROP TABLE bank_transaction_refs; PRAGMA user_version=21;")
        .unwrap();
    let mut upgraded = store::configure(legacy, true).unwrap();
    let repeated = crate::bank_file::import(&mut upgraded, "2026-11-02", original, true).unwrap();
    assert_eq!(repeated.status, "already imported");
    assert_eq!(repeated.event, event);
    assert_eq!(count(&upgraded), 0);
}

#[test]
fn verification_preserves_rejected_and_failed_versions_and_posts_once() {
    let mut db = fresh();
    let lines = include_str!("../cases/journal-review.erp")
        .lines()
        .filter(|l| !l.starts_with('#'))
        .collect::<Vec<_>>();
    for line in &lines[..2] {
        post(&mut db, line).unwrap();
    }
    let original = report::run(&db, "9999-12-31", "trial").unwrap();
    for event in [
        "2026-07-30 X verify-approve JV-731 MIKA",
        "2026-07-30 X verify-approve JV-731 AYA",
        "2026-07-30 X verify-submit MIKA MIKA 2026-07-30 F 2026-07-30 5100 D 1 1000 C 1",
        "2026-07-30 X verify-submit MIKA REN 2026-07-30 F 2026-07-30 5100 D 2 1000 C 1",
    ] {
        assert!(post(&mut db, event).is_err());
        assert!(report::trace(&db, "X", "9999-12-31").is_err());
    }
    for line in &lines[2..7] {
        post(&mut db, line).unwrap();
    }
    assert_eq!(original, report::run(&db, "9999-12-31", "trial").unwrap());
    assert!(post(&mut db, "2026-08-01 DUP verify-approve REV-2 REN").is_err());
    assert!(post(&mut db,"2026-08-01 STALE verify-resubmit CHECK-1 MIKA REN 2026-08-01 F 2026-07-30 5100 D 1 1000 C 1").is_err());
    let sim = store::simulate(&mut db, &lines[7].split_whitespace().collect::<Vec<_>>()).unwrap();
    assert!(!sim.existing);
    assert!(sim.entries.contains("CHECK-3.GL"));
    assert!(sim.centers.contains("ASSY"));
    assert_eq!(original, report::run(&db, "9999-12-31", "trial").unwrap());
    assert!(post(&mut db, lines[7]).unwrap());
    assert!(!post(&mut db, lines[7]).unwrap());
    assert!(post(&mut db, "2026-08-01 DUP verify-approve REV-3 REN").is_err());
    let history = report::run(&db, "2026-08-01", "journal-verification").unwrap();
    assert_eq!(
        history
            .lines()
            .skip(1)
            .map(|l| l.split('\t').nth(4).unwrap())
            .collect::<Vec<_>>(),
        [
            "Submitted",
            "Rejected",
            "Submitted",
            "Failed",
            "Submitted",
            "Posted"
        ]
    );
    assert!(history.contains("PERIOD-CLOSED"));
    assert!(history.contains("CHECK-3.GL"));
    assert_eq!(
        report::run(&db, "2026-07-31", "journal-verification")
            .unwrap()
            .lines()
            .count(),
        4
    );
    db.execute_batch(include_str!("training.sql")).unwrap();
    let (n, total): (i64, i64) = db
        .query_row(
            "SELECT count(*),sum(HSL) FROM ACDOCA WHERE RACCT='5100'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!((n, total), (1, 4500));
    assert!(
        report::trace(&db, "CHECK-3.GL", "2026-08-01")
            .unwrap()
            .contains("CHECK-1")
    );
    assert_eq!(
        db.query_row(
            "SELECT count(*) FROM center_assignments WHERE center='ASSY'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        1
    );
}

#[test]
fn approved_open_period_keeps_the_requested_posting_day_and_checks_new_duplicate_references() {
    let mut db = fresh();
    post(
        &mut db,
        "2026-07-30 A verify-submit MIKA REN 2026-07-29 X 2026-07-28 5100 D 120 1000 C 120",
    )
    .unwrap();
    post(&mut db, "2026-07-31 OK verify-approve A REN").unwrap();
    let header:(String,String)=db.query_row("SELECT d.day,v.doc_date FROM vouchers v JOIN documents d ON v.doc=d.id WHERE v.doc='OK.GL'",[],|r| Ok((r.get(0)?,r.get(1)?))).unwrap();
    assert_eq!(header, ("2026-07-29".into(), "2026-07-28".into()));
    assert!(
        !report::run(&db, "2026-07-30", "journal-verification")
            .unwrap()
            .contains("Posted")
    );
    post(
        &mut db,
        "2026-08-01 B verify-submit MIKA REN 2026-08-01 FEE 2026-08-01 5100 D 80 1000 C 80",
    )
    .unwrap();
    post(
        &mut db,
        "2026-08-01 REAL journal FEE 2026-08-01 5100 D 80 1000 C 80",
    )
    .unwrap();
    post(&mut db, "2026-08-02 DEC verify-approve B REN").unwrap();
    assert!(
        report::run(&db, "2026-08-02", "journal-verification")
            .unwrap()
            .contains("DUPLICATE-REFERENCE")
    );
    assert!(report::trace(&db, "DEC.GL", "2026-08-02").is_err());
}

#[test]
fn existing_books_gain_an_empty_verification_history_without_renumbering() {
    let mut db = fresh_at(22);
    post(
        &mut db,
        "2026-04-30 OLD journal APR 2026-04-29 5100 D 6 1000 C 6",
    )
    .unwrap();
    let before = report::trace(&db, "OLD", "2026-04-30").unwrap();
    let mut db = store::configure(db, true).unwrap();
    assert_eq!(before, report::trace(&db, "OLD", "2026-04-30").unwrap());
    assert_eq!(
        report::run(&db, "9999-12-31", "journal-verification")
            .unwrap()
            .lines()
            .count(),
        1
    );
    post(
        &mut db,
        "2026-05-01 FIRST verify-submit MIKA REN 2026-05-01 MAY 2026-05-01 5100 D 5 1000 C 5",
    )
    .unwrap();
    assert_eq!(
        report::run(&db, "9999-12-31", "journal-verification")
            .unwrap()
            .lines()
            .count(),
        2
    );
}

#[test]
fn approval_rechecks_the_frozen_amounts_before_creating_a_journal() {
    let mut db = fresh();
    post(
        &mut db,
        "2026-07-31 R verify-submit MIKA REN 2026-07-31 FEE 2026-07-31 5100 D 100 1000 C 100",
    )
    .unwrap();
    // An externally edited SQLite file may still pass foreign-key checks.
    db.execute(
        "UPDATE verification_submissions SET line_args='5100 D 100 1000 C 10' WHERE doc='R'",
        [],
    )
    .unwrap();
    assert!(post(&mut db, "2026-08-01 OK verify-approve R REN").is_err());
    for id in ["OK", "OK.GL"] {
        assert!(report::trace(&db, id, "9999-12-31").is_err());
    }
    assert_eq!(
        db.query_row("SELECT count(*) FROM verification_decisions", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn period_inquiry_uses_the_first_effective_close_known_on_the_key_date() {
    let mut db = fresh();
    store::initialize_company(&db, "H001").unwrap();
    replay(&mut db, "2028-02-29 FEB close\n2028-04-30 APR close");
    let inquiry = |day: &str, posting: &str| {
        super::api::read(
            &db,
            "/api/posting-period",
            &format!("day={day}&posting={posting}"),
        )
        .unwrap()
    };
    let before = inquiry("2028-02-28", "2028-01-15");
    assert_eq!(before["company"], "H001");
    assert!(before["coveringClose"].is_null());
    assert!(before["history"]["rows"].as_array().unwrap().is_empty());
    let after = inquiry("2028-04-30", "2028-02-29");
    assert_eq!(after["coveringClose"]["id"], "FEB");
    assert_eq!(after["closedThrough"], "2028-04-30");
    assert_eq!(after["history"]["rows"][0][1], "2028-02-29");
    assert_eq!(
        inquiry("2028-04-30", "2028-03-01")["coveringClose"]["id"],
        "APR"
    );
    assert!(inquiry("2028-04-29", "2028-03-01")["coveringClose"].is_null());
    assert!(inquiry("2028-04-30", "2028-05-01")["coveringClose"].is_null());
    assert!(
        super::api::read(
            &db,
            "/api/posting-period",
            "day=2028-04-30&posting=2028-02-30"
        )
        .is_err()
    );
}

#[test]
fn pool_interest_uses_each_days_principal_and_rate_and_settles_only_interest() {
    for (company, case, loan, settle, side) in [
        (
            "L001",
            include_str!("../cases/treasury/interest-plant.erp"),
            "L-80",
            "receive",
            "receivable",
        ),
        (
            "H001",
            include_str!("../cases/treasury/interest-hq.erp"),
            "H-52",
            "pay",
            "payable",
        ),
    ] {
        let mut db = fresh();
        store::initialize_company(&db, company).unwrap();
        replay(&mut db, case);
        let quote = |db: &Connection, as_of: &str, from: &str, end: &str| {
            super::api::read(
                db,
                "/api/pool-interest",
                &format!("day={as_of}&loan={loan}&from={from}&until={end}"),
            )
        };
        let q = quote(&db, "2026-08-31", "2026-08-01", "2026-09-01").unwrap();
        assert_eq!(q["amount"], 362);
        assert_eq!(q["side"], side);
        let segments = q["segments"].as_array().unwrap();
        let detail: Vec<_> = segments
            .iter()
            .map(|v| {
                (
                    v["days"].as_i64().unwrap(),
                    v["principal"].as_i64().unwrap(),
                    v["bp"].as_i64().unwrap(),
                )
            })
            .collect();
        assert_eq!(
            detail,
            [(2, 100000, 365), (1, 60000, 365), (28, 60000, 730)]
        );
        assert!(quote(&db, "2026-08-30", "2026-08-01", "2026-09-01").is_err());
        let accrued = format!("2026-08-31 ACC pool-interest {loan} INT-0831 2026-08-01 2026-09-01");
        assert!(post(&mut db, &accrued).unwrap());
        assert!(!post(&mut db, &accrued).unwrap());
        let figures: Vec<(String, i64)> = db
            .prepare("SELECT account,amount FROM lines WHERE doc='ACC' ORDER BY ordinal")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        let expected = if settle == "receive" {
            ("1161", "4100")
        } else {
            ("5600", "2161")
        };
        assert_eq!(
            figures,
            [(expected.0.to_owned(), 362), (expected.1.to_owned(), -362)]
        );
        assert!(
            post(
                &mut db,
                &format!("2026-08-31 DUP pool-interest {loan} DUP 2026-08-29 2026-09-01")
            )
            .is_err()
        );
        assert!(
            post(
                &mut db,
                &format!("2026-08-31 LATE pool-rate {loan} 2026-08-20 100")
            )
            .is_err()
        );
        let principal_action = if settle == "receive" {
            "pool-collect"
        } else {
            "pool-repay"
        };
        assert!(
            post(
                &mut db,
                &format!("2026-08-31 LATE {principal_action} {loan} LATER 20")
            )
            .is_err()
        );
        post(
            &mut db,
            &format!("2026-09-01 PART pool-interest-{settle} ACC INT-CASH 200"),
        )
        .unwrap();
        assert!(
            post(
                &mut db,
                &format!("2026-09-01 OVER pool-interest-{settle} ACC BAD 163")
            )
            .is_err()
        );
        let before = report::run(&db, "2026-08-31", "pool-interest").unwrap();
        assert!(before.contains("362\t0\t362"));
        post(
            &mut db,
            &format!("2026-09-02 FINAL pool-interest-{settle} ACC INT-FINAL 162"),
        )
        .unwrap();
        assert!(
            report::run(&db, "2026-09-02", "pool-interest")
                .unwrap()
                .contains("362\t362\t0")
        );
        assert!(
            report::run(&db, "2026-09-02", "pool-loans")
                .unwrap()
                .contains("100000\t40000\t60000")
        );
    }
}

#[test]
fn old_pool_loans_gain_interest_conditions_without_changing_principal_and_round_once() {
    let mut old = fresh_at(23);
    post(&mut old, "2028-02-28 L pool-lend H001 SW 1000").unwrap();
    let before = report::run(&old, "2028-02-28", "pool-loans").unwrap();
    let mut db = store::configure(old, true).unwrap();
    assert_eq!(
        before,
        report::run(&db, "2028-03-01", "pool-loans").unwrap()
    );
    assert!(
        super::pool_interest::quote(&db, "2028-03-01", "L", "2028-02-28", "2028-03-01").is_err()
    );
    post(&mut db, "2028-02-28 R pool-rate L 2028-02-28 1460").unwrap();
    let q =
        super::pool_interest::quote(&db, "2028-02-29", "L", "2028-02-28", "2028-03-01").unwrap();
    assert_eq!(q.amount, 1); // 0.40 + 0.40 rounds once to 1 JPY over leap day.
    post(
        &mut db,
        "2028-02-29 A pool-interest L TWO 2028-02-28 2028-03-01",
    )
    .unwrap();
    post(&mut db, "2028-03-01 R0 pool-rate L 2028-03-01 0").unwrap();
    post(
        &mut db,
        "2028-03-01 Z pool-interest L ZERO 2028-03-01 2028-03-02",
    )
    .unwrap();
    assert!(post(&mut db, "2028-03-01 X pool-interest-receive Z ZERO-BANK 1").is_err());
    post(&mut db, "2028-03-02 BIG pool-rate L 2028-03-02 4294967295").unwrap();
    assert!(
        super::pool_interest::quote(&db, "2032-03-02", "L", "2028-03-02", "2032-03-02")
            .err()
            .unwrap()
            .to_string()
            .contains("supported JPY posting size")
    );
}

#[test]
fn grir_maintenance_changes_only_clearing_and_price_variance_at_its_own_date() {
    let mut db = fresh();
    let events = include_str!("../cases/grir-maintenance.erp");
    let (before, after) = events.split_once("2026-08-31 MAINT-104").unwrap();
    replay(&mut db, before);
    let at = |db: &Connection, day: &str, name: &str| report::run(db, day, name).unwrap();
    let received = at(&db, "2026-08-28", "stock");
    let payables = at(&db, "2026-08-28", "open");
    let lines = |db: &Connection, id: &str| -> Vec<(String, i64)> {
        db.prepare("SELECT account,amount FROM lines WHERE doc=?1 ORDER BY ordinal")
            .unwrap()
            .query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    };
    let sim = store::simulate(
        &mut db,
        &["2026-08-31", "MAINT-104", "grir-maintain", "ACK-104"],
    )
    .unwrap();
    assert!(sim.entries.contains("12800"));
    assert!(lines(&db, "MAINT-104").is_empty());
    assert!(at(&db, "2026-08-31", "grir-maintenance").contains("Confirmed"));
    let maintain = "2026-08-31 MAINT-104 grir-maintain ACK-104";
    assert!(post(&mut db, maintain).unwrap());
    assert!(!post(&mut db, maintain).unwrap());
    assert_eq!(
        lines(&db, "MAINT-104"),
        [("2100".into(), 12800), ("5200".into(), -12800)]
    );
    assert!(post(&mut db, "2026-08-31 AGAIN grir-maintain ACK-104").is_err());
    assert!(post(&mut db, "2026-08-31 EARLY bill-part GR-A 1 3200").is_err());
    assert_eq!(at(&db, "2026-08-31", "stock"), received);
    assert_eq!(at(&db, "2026-08-31", "open"), payables);
    assert!(at(&db, "2026-08-28", "grir").contains("GR-A\tPO-104"));
    assert!(!at(&db, "2026-08-31", "grir").contains("GR-A"));
    assert!(at(&db, "2026-08-31", "grir").contains("GR-C\tPO-140\tRIM\tWHEEL\t4\t12800"));
    replay(&mut db, after.split_once('\n').unwrap().1);
    assert_eq!(
        lines(&db, "CANCEL-104"),
        [("5200".into(), 12800), ("2100".into(), -12800)]
    );
    let history = at(&db, "2026-09-01", "purchase-history");
    assert_eq!(
        history
            .lines()
            .filter(|r| r.contains("\tMAINT-104\t"))
            .count(),
        2
    );
    assert!(history.contains("MAINT-104\tgrir-maintain\tGR-A\t0\t0\t2\t0\t-6400"));
    assert!(history.contains("CANCEL-104\tgrir-cancel\tGR-A\t0\t0\t-2\t2\t6400"));
    assert!(history.contains("CANCEL-104\tgrir-cancel\tGR-B\t0\t0\t-2\t2\t6400"));
    assert!(post(&mut db, "2026-09-02 TWICE grir-cancel MAINT-104 DUPLICATE").is_err());
    assert!(at(&db, "2026-08-31", "grir-maintenance").contains("Posted\tMAINT-104\t\t"));
    assert!(at(&db, "2026-09-01", "grir-maintenance").contains("Cancelled\tMAINT-104\tCANCEL-104"));
    assert!(
        at(&db, "2026-09-02", "grir-position")
            .contains("GR-A\tPO-104\tRIM\tWHEEL\t5\t4\t0\t1\t3200\t3200")
    );
    assert_eq!(at(&db, "2026-09-02", "stock"), received);
    assert!(at(&db, "2026-09-02", "purchases").contains("PO-104\tRIM\tWHEEL\t8\t8\t5\t0\t3"));
    for day in ["2026-08-28", "2026-08-31", "2026-09-01", "2026-09-02"] {
        let audit = at(&db, day, "audit");
        assert!(audit.lines().any(|row| row.starts_with("GR/IR\t")));
        for row in audit.lines().skip(1) {
            let fields: Vec<_> = row.split('\t').collect();
            assert_eq!(fields.len(), 3, "{day}: {row}");
            assert_eq!(fields[1], fields[2], "{day}: {row}");
        }
    }
}

#[test]
fn grir_confirmation_must_still_cover_the_current_receipts_and_invoices() {
    let mut old = fresh_at(24);
    post(&mut old, "2026-06-01 O po V KIT 4 4000").unwrap();
    post(&mut old, "2026-06-02 R receive O 3").unwrap();
    let mut db = store::configure(old, true).unwrap();
    post(&mut db, "2026-06-03 A grir-confirm O MEMO-A").unwrap();
    post(&mut db, "2026-06-03 B bill-part R 1 3900").unwrap();
    assert!(post(&mut db, "2026-06-03 BAD grir-maintain A").is_err());
    post(&mut db, "2026-06-03 A2 grir-confirm O MEMO-B").unwrap();
    post(&mut db, "2026-06-04 R2 receive O 1").unwrap();
    assert!(post(&mut db, "2026-06-04 BAD2 grir-maintain A2").is_err());
    post(&mut db, "2026-06-04 A3 grir-confirm O MEMO-C").unwrap();
    post(&mut db, "2026-06-04 M grir-maintain A3").unwrap();
    let state = report::run(&db, "2026-06-04", "grir-maintenance").unwrap();
    assert_eq!(state.matches("Outdated").count(), 2);
    assert!(state.contains("MEMO-C\t2026-06-04\t3\t12000\tPosted"));
    assert!(post(&mut db, "2026-06-05 NONE grir-confirm O NOTHING").is_err());
    assert!(post(&mut db, "2026-06-30 CL close").is_ok());
    assert!(post(&mut db, "2026-06-30 BACK grir-cancel M WRONG-DAY").is_err());
    post(&mut db, "2026-07-01 C grir-cancel M CORRECTED-ADVICE").unwrap();
    post(&mut db, "2026-07-02 B2 bill R 8100").unwrap();
    post(&mut db, "2026-07-02 B3 bill R2 4000").unwrap();
    assert_eq!(
        report::run(&db, "2026-07-02", "grir")
            .unwrap()
            .lines()
            .count(),
        1
    );
}

#[test]
fn end_of_day_monitor_uses_known_statements_and_each_days_ledger() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/bank-file-books.erp"));
    let opening = include_str!("../cases/bank-opening.xml");
    crate::bank_file::import(&mut db, "2026-06-03", opening, true).unwrap();
    let monitor = |db: &Connection, day: &str| report::run(db, day, "bank-monitor").unwrap();
    let received = monitor(&db, "2026-06-03");
    assert_eq!(received.lines().count(), 15);
    assert!(received.contains("2026-06-01\t1\tLAB-STATEMENT-62\t2026-06-03\t100000\t100000\t1\t0"));
    assert!(monitor(&db, "2026-06-02").contains("2026-06-01\t0\t\t\t\t100000\t\t"));
    // A second statement closes on the same day with no new items.
    let (header, rest) = opening.split_once("<Ntry>").unwrap();
    let ending = rest.split_once("</Ntry>").unwrap().1;
    let empty = format!("{header}{ending}")
        .replace("62", "63")
        .replace("2026-05-31", "2026-06-01")
        .replace(">0</Amt>", ">100000</Amt>");
    crate::bank_file::import(&mut db, "2026-06-04", &empty, true).unwrap();
    post(&mut db, "2026-06-04 M reconcile BS-2026-06-01-62.1 OPEN").unwrap();
    post(&mut db, "2026-06-05 U unmatch M").unwrap();
    assert_eq!(monitor(&db, "2026-06-03"), received);
    assert!(
        monitor(&db, "2026-06-04")
            .contains("2026-06-01\t2\tLAB-STATEMENT-63\t2026-06-04\t100000\t100000\t1\t1")
    );
    assert!(
        monitor(&db, "2026-06-05")
            .contains("2026-06-01\t2\tLAB-STATEMENT-63\t2026-06-04\t100000\t100000\t1\t0")
    );
    assert!(!monitor(&db, "2026-06-15").contains("2026-06-01"));
}

#[test]
fn completed_receipts_remain_open_until_gl_clearing_and_resets_are_historical() {
    use crate::{gl_items, ledger::Ledger::Base};
    let mut db = fresh();
    let (before, after) = include_str!("../cases/gl-clearing.erp")
        .split_once("2026-08-01 CLR-A")
        .unwrap();
    replay(&mut db, before);
    let selection = |db: &Connection, at: &str, status: &str, po: &str| {
        gl_items::items(db, at, Base, Some("2100"), status, None, Some(po)).unwrap()
    };
    let july = selection(&db, "2026-07-31", "OPEN", "PO-A");
    assert_eq!(july.lines().count() - 1, 5);
    assert!(!july.contains("CLR-A"));
    assert!(
        gl_items::proposals(&db, "2026-07-31")
            .unwrap()
            .contains("PO-A\t5\t16000\t16000\t0\tReady")
    );
    assert!(post(&mut db, "2026-08-01 BAD gl-clear PO-B").is_err());
    let preview = store::simulate(&mut db, &["2026-08-01", "CLR-A", "gl-clear", "PO-A"]).unwrap();
    assert_eq!(preview.clearing.lines().count() - 1, 5);
    assert!(
        preview
            .entries
            .lines()
            .skip(1)
            .all(|row| row.split('\t').nth(3) == Some(""))
    );
    assert_eq!(selection(&db, "2026-08-01", "OPEN", "PO-A"), july);
    let financial = report::run(&db, "2026-08-04", "trial").unwrap();
    replay(&mut db, &format!("2026-08-01 CLR-A{after}"));
    assert_eq!(selection(&db, "2026-07-31", "OPEN", "PO-A"), july);
    assert_eq!(
        selection(&db, "2026-08-01", "OPEN", "PO-A").lines().count(),
        1
    );
    let cleared = selection(&db, "2026-08-01", "CLEARED", "PO-A");
    assert_eq!(cleared.matches("CLR-A\t2026-08-01").count(), 5);
    assert!(!cleared.contains("RESET-A"));
    let reopened = selection(&db, "2026-08-03", "OPEN", "PO-A");
    assert_eq!(reopened.matches("RESET-A\t2026-08-03").count(), 5);
    assert_eq!(
        selection(&db, "2026-08-04", "CLEARED", "PO-A")
            .matches("CLR-A2\t2026-08-04")
            .count(),
        5
    );
    assert_eq!(financial, report::run(&db, "2026-08-04", "trial").unwrap());
    assert_eq!(
        selection(&db, "2026-08-04", "OPEN", "PO-B").lines().count(),
        2
    );
    assert!(post(&mut db, "2026-08-04 AGAIN gl-clear PO-A").is_err());
    assert!(post(&mut db, "2026-08-04 NO gl-reset CLR-A DUP").is_err());
    assert!(!post(&mut db, "2026-08-04 CLR-A2 gl-clear PO-A").unwrap());
    assert!(gl_items::items(&db, "2026-07-31", Base, Some("1000"), "OPEN", None, None).is_err());
    let range = gl_items::items(
        &db,
        "2026-08-04",
        Base,
        Some("2100"),
        "ALL",
        Some("2026-07-21"),
        None,
    )
    .unwrap();
    assert_eq!(range.lines().count(), 2);
    assert!(range.contains("BILL-A3"));
    assert!(
        gl_items::items(
            &db,
            "2026-07-31",
            Base,
            Some("2100"),
            "ALL",
            Some("2026-08-01"),
            None
        )
        .is_err()
    );
}

#[test]
fn schema_25_grir_lines_gain_history_without_inventing_clearings() {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch(include_str!("schema.sql")).unwrap();
    for migration in store::UPGRADES.iter().take(24) {
        db.execute_batch(migration).unwrap();
    }
    assert_eq!(
        db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        25
    );
    let mut old = db;
    replay(
        &mut old,
        include_str!("../cases/grir-maintenance.erp")
            .split("2026-09-01")
            .next()
            .unwrap(),
    );
    let before = report::run(&old, "2026-08-31", "trial").unwrap();
    let mut db = store::configure(old, true).unwrap();
    let proposals = crate::gl_items::proposals(&db, "2026-08-31").unwrap();
    assert!(proposals.contains("PO-104\t5\t25600\t25600\t0\tReady"));
    assert!(post(&mut db, "2026-08-31 G gl-clear PO-104").unwrap());
    let after = report::run(&db, "2026-08-31", "trial").unwrap();
    let new_account = "2185\tOutgoing bank transfer clearing\t0\t0\t0\t0\n";
    assert!(after.contains(new_account));
    assert_eq!(before, after.replace(new_account, ""));
    assert!(post(&mut db, "2026-09-01 Z grir-cancel MAINT-104 CORRECTION").unwrap());
    let open = crate::gl_items::items(
        &db,
        "2026-09-01",
        crate::ledger::Ledger::Base,
        Some("2100"),
        "OPEN",
        None,
        Some("PO-104"),
    )
    .unwrap();
    assert_eq!(open.lines().count(), 2);
    assert!(open.contains("\tZ\tgrir-cancel\t"));
}

#[test]
fn released_pool_payments_and_statement_debits_have_distinct_evidence() {
    let mut db = fresh();
    store::initialize_company(&db, "H001").unwrap();
    let run = "2026-11-01 P pool-lend L001 TOP-1101 35000 F111 PR-000001 2026-10-30 2026-11-01 RUN01 L001";
    assert!(post(&mut db, &run.replace("2026-10-30", "2026-11-02")).is_err());
    assert!(post(&mut db, &run.replace("RUN01 L001", "RUN01 H001")).is_err());
    let sim = store::simulate(&mut db, &run.split_whitespace().collect::<Vec<_>>()).unwrap();
    assert!(sim.entries.contains("2185"));
    assert!(post(&mut db, run).unwrap());
    assert!(!post(&mut db, run).unwrap());
    assert!(
        post(
            &mut db,
            &run.replace("01 P ", "01 P2 ")
                .replace("TOP-1101", "TOP-1102")
        )
        .is_err()
    );
    assert!(
        post(
            &mut db,
            &run.replace("01 P ", "01 P3 ")
                .replace("TOP-1101", "TOP-1102")
                .replace("000001", "000002")
        )
        .is_err()
    );
    assert_eq!(
        db.query_row(
            "SELECT count(*) FROM lines WHERE doc='P' AND account='1000'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
    assert!(
        report::run(&db, "2026-11-01", "pool-loans")
            .unwrap()
            .contains("35000\t0\t35000")
    );
    assert!(post(&mut db, "2026-11-01 RATE pool-rate P 2026-11-01 100").unwrap());
    crate::pool_interest::quote(&db, "2026-11-01", "P", "2026-11-01", "2026-11-02").unwrap();
    let xml = include_str!("../cases/treasury/transfer-H001.xml");
    crate::bank_file::import(&mut db, "2026-11-01", xml, true).unwrap();
    let item = |r: &str| {
        db.query_row("SELECT doc FROM bank_lines WHERE bank_ref=?1", [r], |v| {
            v.get::<_, String>(0)
        })
        .unwrap()
    };
    let (first, second) = (item("HDB-01"), item("HDB-02"));
    assert!(
        post(
            &mut db,
            &format!("2026-11-01 BAD transfer-debit P {second}")
        )
        .is_err()
    );
    let matched = format!("2026-11-01 B transfer-debit P {first}");
    assert!(post(&mut db, &matched).unwrap());
    assert!(post(&mut db, &matched.replace("01 B ", "01 B2 ")).is_err());
    assert!(post(&mut db, &format!("2026-11-01 WRONG reconcile {second} B")).is_err());
    assert!(post(&mut db, &format!("2026-11-01 OK reconcile {first} B")).unwrap());
    assert_eq!(
        db.query_row(
            "SELECT sum(amount) FROM lines WHERE account='2185'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
    assert_eq!(
        db.query_row(
            "SELECT sum(amount) FROM lines WHERE account='1000'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        -35000
    );
}

#[test]
fn transfer_repayment_preserves_legacy_principal_and_requires_individual_bank_evidence() {
    let mut old = fresh_at(26);
    store::initialize_company(&old, "H001").unwrap();
    post(&mut old, "2026-10-29 OLD pool-borrow L001 FIRST 50000").unwrap();
    post(&mut old, "2026-10-30 RATE pool-rate OLD 2026-10-30 100").unwrap();
    let mut db = store::configure(old, true).unwrap();
    assert_eq!(
        db.query_row("SELECT COUNT(*) FROM transfer_payments", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    let run =
        "2026-11-01 P pool-repay OLD TOP-1101 35000 F111 PR-000001 2026-10-30 2026-11-01 SET1 L001";
    assert!(post(&mut db, &run.replace("35000", "50001")).is_err());
    assert!(post(&mut db, run).unwrap());
    assert!(
        report::run(&db, "2026-10-31", "pool-loans")
            .unwrap()
            .contains("50000\t0\t50000")
    );
    assert!(
        report::run(&db, "2026-11-01", "pool-loans")
            .unwrap()
            .contains("50000\t35000\t15000")
    );
    let quote = serde_json::to_value(
        crate::pool_interest::quote(&db, "2026-11-01", "OLD", "2026-10-30", "2026-11-02").unwrap(),
    )
    .unwrap();
    assert_eq!(quote["segments"][1]["principal"], 15000);
    let xml = include_str!("../cases/treasury/transfer-H001.xml").replacen(
        "</TxDtls>",
        "</TxDtls><TxDtls><Refs><EndToEndId>OTHER</EndToEndId></Refs></TxDtls>",
        1,
    );
    crate::bank_file::import(&mut db, "2026-11-01", &xml, true).unwrap();
    let item = db
        .query_row(
            "SELECT doc FROM bank_lines WHERE bank_ref='HDB-01'",
            [],
            |r| r.get::<_, String>(0),
        )
        .unwrap();
    assert!(post(&mut db, &format!("2026-11-01 BAD transfer-debit P {item}")).is_err());
    assert_eq!(
        db.query_row("SELECT count(*) FROM documents WHERE id='BAD'", [], |r| r
            .get::<_, i64>(
            0
        ))
        .unwrap(),
        0
    );
}

#[test]
fn cash_forecast_keeps_legal_entities_sides_and_due_dates_separate() {
    let mut db = fresh();
    replay(&mut db, include_str!("../cases/treasury/cash-forecast.erp"));
    let quote = |db: &Connection, cut, end, reserve| {
        crate::cash_flow::analyze(db, cut, end, reserve, &[]).unwrap()
    };
    let q = quote(&db, "2026-07-31", "2026-08-31", 20000);
    assert_eq!(
        (&q["actual"], &q["planned"], &q["ceiling"]),
        (&"110000".into(), &"94000".into(), &"58000".into())
    );
    assert_eq!(q["lowest"], "78000");
    assert_eq!(q["lowDate"], "2026-08-05");
    assert_eq!(q["buckets"][1]["gross"], "20000");
    assert_eq!(q["buckets"][1]["offset"], "10000");
    assert_eq!(q["buckets"][0]["expected"], "-24000");
    assert_eq!(
        quote(&db, "2026-07-31", "2026-08-04", 20000)["ceiling"],
        "82000"
    );
    post(&mut db, "2026-08-01 CLR clear AR-A BANK").unwrap();
    post(&mut db, "2026-08-03 RST reset CLR").unwrap();
    assert_eq!(quote(&db, "2026-07-31", "2026-08-31", 20000), q);
    let cleared = quote(&db, "2026-08-01", "2026-08-31", 20000);
    assert_eq!(cleared["planned"], "94000");
    assert_eq!(cleared["buckets"][1]["offset"], "0");
    let reset = quote(&db, "2026-08-03", "2026-08-31", 20000);
    assert_eq!(reset["buckets"][1]["offset"], "10000");
    let no_funds = quote(&db, "2026-07-31", "2026-08-31", 100000);
    assert_eq!(no_funds["ceiling"], "0");
    assert_eq!(no_funds["shortfall"], "22000");
    assert!(crate::cash_flow::analyze(&db, "2026-07-31", "2026-07-30", 0, &[]).is_err());
}

#[test]
fn cash_forecast_minimum_uses_daily_closes_when_the_first_flow_is_positive() {
    let mut db = fresh();
    post(
        &mut db,
        "2026-07-31 A ar-invoice AO R-1 2026-07-31 2026-07-31 5000",
    )
    .unwrap();
    let q = crate::cash_flow::analyze(&db, "2026-07-31", "2026-08-01", 0, &[]).unwrap();
    assert_eq!(q["actual"], "0");
    assert_eq!(q["lowest"], "5000");
    assert_eq!(q["prudent"], "0");
    assert_eq!(q["lowDate"], "2026-07-31");
}

#[test]
fn each_released_payment_contributes_once_through_the_bank_debit() {
    use crate::cash_flow::{PaymentRequest, analyze};
    let mut db = fresh();
    store::initialize_company(&db, "H001").unwrap();
    post(&mut db, "2026-10-01 CAP capital 100000").unwrap();
    let requests = [PaymentRequest {
        id: "PR-000001".into(),
        reference: "TOP-1101".into(),
        due: "2026-11-01".into(),
        released: "2026-10-30".into(),
        payer: "H001".into(),
        receiver: "L001".into(),
        amount: "35000".into(),
    }];
    let run = "2026-11-01 PAY pool-lend L001 TOP-1101 35000 F111 PR-000001 2026-10-30 2026-11-01 RUN01 L001";
    post(&mut db, run).unwrap();
    let xml = include_str!("../cases/treasury/transfer-H001.xml");
    crate::bank_file::import(&mut db, "2026-11-02", xml, true).unwrap();
    let item: String = db
        .query_row(
            "SELECT doc FROM bank_lines WHERE bank_ref='HDB-01'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    post(
        &mut db,
        &format!("2026-11-02 DEBIT transfer-debit PAY {item}"),
    )
    .unwrap();
    for (day, level, actual, planned) in [
        ("2026-10-29", "", "100000", "100000"),
        ("2026-10-30", "LAB_REQ", "100000", "65000"),
        ("2026-11-01", "SI_CIT", "100000", "65000"),
        ("2026-11-02", "ACTUAL", "65000", "65000"),
    ] {
        let q = analyze(&db, day, "2026-11-30", 0, &requests).unwrap();
        assert_eq!(q["actual"], actual);
        assert_eq!(q["planned"], planned);
        let movement: Vec<_> = q["items"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|i| i["doc"] != "CAP")
            .collect();
        if level.is_empty() {
            assert!(movement.is_empty());
        } else {
            assert_eq!(movement.len(), 1);
            assert_eq!(movement[0]["level"], level);
        }
    }
}
