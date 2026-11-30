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
    assert!(report::trace(&db, "I").is_err());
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
        assert!(report::trace(&db, "X").is_err());
        assert_eq!(open_report(&db, "2026-05-01"), unchanged);
    }
}
