use crate::{
    bank_balances,
    store::{self, Posting},
};
use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

// The confirmation and its cancellation are treasury evidence. They have no journal lines.
const ACTIVE: &str = "SELECT m.* FROM cash_flow_matches m JOIN documents d ON d.id=m.doc
 WHERE d.day<=?1 AND NOT EXISTS (SELECT 1 FROM cash_flow_resets z JOIN documents zd ON zd.id=z.doc
 WHERE z.match_id=m.doc AND zd.day<=?1)";

pub(crate) fn confirmed_item(db: &Connection, day: &str, payment: &str) -> Result<Option<String>> {
    Ok(db
        .query_row(
            &format!("SELECT statement_item FROM ({ACTIVE}) WHERE payment=?2"),
            [day, payment],
            |r| r.get(0),
        )
        .optional()?)
}

pub(crate) fn confirmed_payment(db: &Connection, day: &str, item: &str) -> Result<Option<String>> {
    Ok(db
        .query_row(
            &format!("SELECT payment FROM ({ACTIVE}) WHERE statement_item=?2"),
            [day, item],
            |r| r.get(0),
        )
        .optional()?)
}

// Present same-amount debits for inspection, including rows whose bank supplied a different ID.
// The posting path uses the same decision as the suggested candidate in the workbench.
fn candidates(db: &Connection, day: &str, payment: &str) -> Result<Vec<Value>> {
    let mut stmt = db.prepare(&format!(
        "SELECT b.doc,b.bank_ref,r.booking_day,s.statement_id,v.reference,
            (SELECT json_group_array(x.end_to_end_id ORDER BY x.ordinal) FROM bank_transaction_refs x WHERE x.item=b.doc),
            EXISTS(SELECT 1 FROM bank_transaction_refs x WHERE x.item=b.doc AND x.batch_entry=1),
            EXISTS(SELECT 1 FROM bank_matches m JOIN documents md ON md.id=m.doc WHERE m.statement=b.doc AND md.day<=?1
              AND NOT EXISTS(SELECT 1 FROM bank_resets z JOIN documents zd ON zd.id=z.doc WHERE z.match_id=m.doc AND zd.day<=?1)),
            EXISTS(SELECT 1 FROM transfer_debits td JOIN documents dd ON dd.id=td.doc WHERE td.statement_item=b.doc AND dd.day<=?1),
            EXISTS(SELECT 1 FROM ({ACTIVE}) a WHERE a.statement_item=b.doc AND a.payment!=t.doc)
         FROM transfer_payments t JOIN vouchers v ON v.doc=t.doc JOIN lines l ON l.doc=t.doc AND l.account='2185'
         JOIN bank_lines b ON b.amount=l.amount JOIN bank_statement_rows r ON r.doc=b.doc
         JOIN bank_statements s ON s.doc=r.statement JOIN documents i ON i.id=s.doc
         WHERE t.doc=?2 AND t.run_day<=?1 AND i.day<=?1 AND r.booking_day BETWEEN t.run_day AND ?1
           AND s.account_id=(SELECT code || '-JPY' FROM company)
         ORDER BY s.sequence,r.ordinal"
    ))?;
    let mut rows = stmt.query([day, payment])?;
    let mut result = Vec::new();
    while let Some(r) = rows.next()? {
        let key: String = r.get(0)?;
        let reference: String = r.get(4)?;
        let ids: Vec<Option<String>> = serde_json::from_str(&r.get::<_, String>(5)?)?;
        let exact =
            ids.len() == 1 && ids[0].as_ref() == Some(&reference) && !r.get::<_, bool>(6)?;
        let occupied = r.get::<_, bool>(7)? || r.get::<_, bool>(8)? || r.get::<_, bool>(9)?;
        result.push(
            json!({"item":key,"bank_ref":r.get::<_,String>(1)?,"booking_day":r.get::<_,String>(2)?,
            "statement":r.get::<_,String>(3)?,"ids":ids,"exact":exact,"occupied":occupied}),
        );
    }
    Ok(result)
}

pub(crate) fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("flow-match", [payment, item]) => {
            let pending:bool=p.db.query_row("SELECT EXISTS(SELECT 1 FROM transfer_payments t WHERE t.doc=?1 AND NOT EXISTS(SELECT 1 FROM transfer_debits d WHERE d.payment=t.doc))",[payment],|r|r.get(0))?;
            ensure!(
                pending && confirmed_item(p.db, p.day, payment)?.is_none(),
                "支払は引落記帳済み、未登録、または資金明細と照合済みです。"
            );
            let matches = candidates(p.db, p.day, payment)?;
            let mut exact = matches
                .iter()
                .filter(|r| r["exact"] == true && r["occupied"] == false);
            ensure!(
                exact.next().is_some_and(|r| r["item"] == *item) && exact.next().is_none(),
                "口座・金額・記帳日と単一の EndToEndId が一致する未使用明細を一件に特定してください。"
            );
            p.db.execute(
                "INSERT INTO cash_flow_matches VALUES (?1,?2,?3)",
                params![p.id, payment, item],
            )?;
            p.link(payment)?;
            p.link(item)?;
        }
        ("flow-unmatch", [source]) => {
            let active: bool = p.db.query_row(
                &format!("SELECT EXISTS(SELECT 1 FROM ({ACTIVE}) WHERE doc=?2)"),
                [p.day, source],
                |r| r.get(0),
            )?;
            ensure!(active, "有効な資金照合の受付IDを指定してください。");
            p.db.execute(
                "INSERT INTO cash_flow_resets VALUES (?1,?2)",
                [p.id, *source],
            )?;
            p.link(source)?;
        }
        _ => bail!("flow-match PAYMENT ITEM / flow-unmatch CONFIRMATION"),
    }
    Ok(())
}

/// End-of-day bank position for executed, outgoing intercompany transfers in the caller's snapshot.
pub fn at(db: &Connection, day: &str) -> Result<Value> {
    let bank = bank_balances::at(db, day, day)?;
    let balance = &bank["balance"];
    let base = balance["booked"]
        .as_str()
        .map(str::parse::<i128>)
        .transpose()?;
    let mut rows = Vec::new();
    let mut pending = 0i128;
    let mut confirmed = 0i128;
    let mut stmt=db.prepare(&format!(
        "SELECT t.doc,t.request_id,v.reference,t.run_day,t.receiver,l.amount,m.doc,m.statement_item
         FROM transfer_payments t JOIN vouchers v ON v.doc=t.doc JOIN lines l ON l.doc=t.doc AND l.account='2185'
         LEFT JOIN ({ACTIVE}) m ON m.payment=t.doc WHERE t.run_day<=?1 AND NOT EXISTS
         (SELECT 1 FROM transfer_debits td JOIN documents d ON d.id=td.doc WHERE td.payment=t.doc AND d.day<=?1)
         ORDER BY t.run_day,t.doc"
    ))?;
    let mut payments = stmt.query([day])?;
    while let Some(r) = payments.next()? {
        let payment: String = r.get(0)?;
        let amount: i64 = r.get(5)?;
        let confirmation: Option<String> = r.get(6)?;
        pending += i128::from(amount);
        if confirmation.is_some() {
            confirmed += i128::from(amount);
        }
        rows.push(json!({"payment":payment,"request":r.get::<_,String>(1)?,"reference":r.get::<_,String>(2)?,"run_day":r.get::<_,String>(3)?,
            "receiver":r.get::<_,String>(4)?,"signed":amount.to_string(),"confirmation":confirmation,"statement_item":r.get::<_,Option<String>>(7)?,
            "candidates":candidates(db,day,&payment)?}));
    }
    let mut history_stmt=db.prepare("SELECT m.doc,d.day,m.payment,m.statement_item,z.doc,zd.day
        FROM cash_flow_matches m JOIN documents d ON d.id=m.doc LEFT JOIN cash_flow_resets z ON z.match_id=m.doc
        LEFT JOIN documents zd ON zd.id=z.doc WHERE d.day<=?1 ORDER BY d.day,d.rowid")?;
    let history=history_stmt.query_map([day],|r|{
        let reset_day:Option<String>=r.get(5)?;
        let reset=reset_day.as_deref().is_some_and(|v|v<=day);
        Ok(json!({"id":r.get::<_,String>(0)?,"day":r.get::<_,String>(1)?,"payment":r.get::<_,String>(2)?,"item":r.get::<_,String>(3)?,
            "reset":if reset{r.get::<_,Option<String>>(4)?}else{None},"reset_day":reset_day.filter(|_|reset)}))
    })?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(
        json!({"company":store::company(db)?,"day":day,"balance":balance,"payments":rows,"history":history,
        "pending":pending.to_string(),"confirmed":confirmed.to_string(),"raw":base.map(|v|(v+pending).to_string()),
        "reconciled":base.map(|v|(v+pending-confirmed).to_string())}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bank_file;
    const XML: &str = include_str!("../cases/treasury/transfer-H001.xml");
    const RUN: &str = "2026-11-01 PAY pool-lend L001 TOP-1101 35000 F111 PR-000001 2026-10-30 2026-11-01 RUN01 L001";

    fn setup(xml: &str) -> Result<Connection> {
        let mut db = store::configure(Connection::open_in_memory()?, true)?;
        db.execute("UPDATE company SET code='H001'", [])?;
        store::replay(&mut db, "2026-10-30 CAP capital 110000", "opening")?;
        store::replay(&mut db, RUN, "payment")?;
        bank_file::import(&mut db, "2026-11-02", xml, true)?;
        Ok(db)
    }

    #[test]
    fn bank_base_and_forecast_reconcile_only_after_confirmation_on_that_day() -> Result<()> {
        let mut db = setup(XML)?;
        let first = "BS-2026-11-01-104.1";
        let second = "BS-2026-11-01-104.2";
        let read = |db: &Connection, d: &str| at(db, d);
        assert!(read(&db, "2026-11-01")?["raw"].is_null());
        let before = read(&db, "2026-11-02")?;
        assert_eq!(before["balance"]["booked"], "40000");
        assert_eq!(before["raw"], "5000");
        assert_eq!(before["reconciled"], "5000");
        assert_eq!(
            before["payments"][0]["candidates"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert!(
            store::replay(
                &mut db,
                &format!("2026-11-03 BAD flow-match PAY {second}"),
                "wrong reference"
            )
            .is_err()
        );
        let confirm = format!("2026-11-03 MATCH flow-match PAY {first}");
        store::replay(&mut db, &confirm, "confirm")?;
        assert_eq!(store::replay(&mut db, &confirm, "retry")?, (0, 1));
        assert_eq!(read(&db, "2026-11-02")?, before);
        assert_eq!(read(&db, "2026-11-03")?["reconciled"], "40000");
        assert_eq!(read(&db, "2026-11-03")?["raw"], "5000");
        assert!(
            store::replay(
                &mut db,
                &format!("2026-11-03 WRONG reconcile {first} CAP"),
                "occupied"
            )
            .unwrap_err()
            .root_cause()
            .to_string()
            .contains("資金照合済み")
        );
        store::replay(&mut db, "2026-11-04 UNMATCH flow-unmatch MATCH", "reset")?;
        let reset = read(&db, "2026-11-04")?;
        assert_eq!(reset["history"][0]["reset"], "UNMATCH");
        assert!(read(&db, "2026-11-03")?["history"][0]["reset"].is_null());
        assert_eq!(reset["reconciled"], "5000");
        store::replay(
            &mut db,
            &format!(
                "2026-11-05 MATCH2 flow-match PAY {first}\n2026-11-06 BOOK transfer-debit PAY {first}\n2026-11-06 REC reconcile {first} BOOK"
            ),
            "post and match",
        )?;
        let settled = read(&db, "2026-11-06")?;
        assert_eq!(settled["payments"], json!([]));
        assert_eq!(settled["reconciled"], "40000");
        assert_eq!(settled["raw"], "40000");
        let lines: i64 = db.query_row(
            "SELECT count(*) FROM lines WHERE doc IN ('MATCH','UNMATCH','MATCH2')",
            [],
            |r| r.get(0),
        )?;
        assert_eq!(lines, 0);
        Ok(())
    }

    #[test]
    fn repeated_reference_and_batch_do_not_prove_a_single_transfer() -> Result<()> {
        for xml in [
            XML.replace("TOP-1102", "TOP-1101"),
            XML.replace("<NtryDtls>", "<NtryDtls><Btch><NbOfTxs>1</NbOfTxs></Btch>"),
        ] {
            let mut db = setup(&xml)?;
            assert!(
                store::replay(
                    &mut db,
                    "2026-11-02 BAD flow-match PAY BS-2026-11-01-104.1",
                    "ambiguous"
                )
                .is_err()
            );
            assert_eq!(at(&db, "2026-11-02")?["history"], json!([]));
        }
        Ok(())
    }
}
