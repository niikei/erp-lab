use crate::{
    report::table,
    store::{self, Posting},
};
use anyhow::{Context, Result, bail, ensure};
use roxmltree::{Document, Node};
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use std::{collections::BTreeSet, fmt::Write};

const XMLNS: &str = "urn:iso:std:iso:20022:tech:xsd:camt.053.001.08";

fn child<'a, 'b>(node: Node<'a, 'b>, name: &str) -> Result<Node<'a, 'b>> {
    let mut found = node.children().filter(|n| n.has_tag_name((XMLNS, name)));
    let first = found
        .next()
        .with_context(|| format!("missing {name} in {}", node.tag_name().name()))?;
    ensure!(
        found.next().is_none(),
        "more than one {name} in {}",
        node.tag_name().name()
    );
    Ok(first)
}

fn path<'a, 'b>(mut node: Node<'a, 'b>, names: &[&str]) -> Result<Node<'a, 'b>> {
    for name in names {
        node = child(node, name)?;
    }
    Ok(node)
}

fn value<'a, 'b>(node: Node<'a, 'b>, names: &[&str]) -> Result<&'a str> {
    let element = path(node, names)?;
    ensure!(
        !element.children().any(|n| n.is_element()),
        "expected text in {}",
        element.tag_name().name()
    );
    element
        .text()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .context("empty CAMT field")
}

fn signed(node: Node<'_, '_>) -> Result<i64> {
    let amount = child(node, "Amt")?;
    ensure!(
        amount.attribute("Ccy") == Some("JPY"),
        "expected a JPY amount"
    );
    let text = value(node, &["Amt"])?;
    let (whole, fraction) = text.split_once('.').unwrap_or((text, ""));
    ensure!(
        !whole.is_empty()
            && whole.bytes().all(|b| b.is_ascii_digit())
            && !text.ends_with('.')
            && fraction.bytes().all(|b| b == b'0'),
        "expected whole yen, found {text}"
    );
    let amount: i64 = whole
        .parse()
        .context("amount exceeds supported integer range")?;
    match value(node, &["CdtDbtInd"])? {
        "CRDT" => Ok(amount),
        "DBIT" => Ok(-amount),
        s => bail!("unsupported debit/credit indicator {s}"),
    }
}

struct Entry {
    reference: String,
    booking: String,
    value: Option<String>,
    amount: i64,
    transaction_refs: Vec<Option<String>>,
    batch_entry: bool,
}

// Keep transaction boundaries, including transactions whose bank supplied no ID.
// Entry-level amounts cannot be assigned to the first transaction in a batch.
fn transaction_refs(entry: Node<'_, '_>) -> Result<Vec<Option<String>>> {
    let mut refs = Vec::new();
    for details in entry
        .children()
        .filter(|n| n.has_tag_name((XMLNS, "NtryDtls")))
    {
        for tx in details
            .children()
            .filter(|n| n.has_tag_name((XMLNS, "TxDtls")))
        {
            let mut reference = None;
            if tx.children().any(|n| n.has_tag_name((XMLNS, "Refs"))) {
                let ids = child(tx, "Refs")?;
                if ids
                    .children()
                    .any(|n| n.has_tag_name((XMLNS, "EndToEndId")))
                {
                    let id = child(ids, "EndToEndId")?;
                    ensure!(
                        !id.children().any(|n| n.is_element()),
                        "expected text in EndToEndId"
                    );
                    reference = Some(
                        id.children()
                            .filter(|n| n.is_text())
                            .filter_map(|n| n.text())
                            .collect(),
                    );
                }
            }
            refs.push(reference);
        }
    }
    Ok(refs)
}

struct Statement {
    name: String,
    sequence: i64,
    opening_day: String,
    opening: i64,
    closing_day: String,
    closing: i64,
    closing_available: Option<i64>,
    entries: Vec<Entry>,
}

fn balance(node: Node<'_, '_>, code: &str) -> Result<Option<(String, i64)>> {
    let mut matched = None;
    for n in node.children().filter(|n| n.has_tag_name((XMLNS, "Bal"))) {
        if value(n, &["Tp", "CdOrPrtry", "Cd"]).ok() == Some(code) {
            ensure!(matched.is_none(), "multiple {code} balances");
            matched = Some((value(n, &["Dt", "Dt"])?.to_owned(), signed(n)?));
        }
    }
    Ok(matched)
}

impl Statement {
    fn parse(xml: &str, account: &str) -> Result<Self> {
        let doc = Document::parse(xml)?;
        let root = doc.root_element();
        ensure!(
            root.has_tag_name((XMLNS, "Document")),
            "expected camt.053.001.08 Document"
        );
        let envelope = child(root, "BkToCstmrStmt")?;
        value(envelope, &["GrpHdr", "MsgId"])?;
        value(envelope, &["GrpHdr", "CreDtTm"])?;
        let s = child(envelope, "Stmt")?;
        ensure!(
            !s.children().any(|n| n.has_tag_name((XMLNS, "StmtPgntn"))),
            "supply a complete, unpaginated statement"
        );
        ensure!(
            value(s, &["Acct", "Id", "Othr", "Id"])? == account
                && value(s, &["Acct", "Ccy"])? == "JPY",
            "wrong bank account or currency"
        );
        let (opening_day, opening) = balance(s, "OPBD")?.context("missing OPBD balance")?;
        let (closing_day, closing) = balance(s, "CLBD")?.context("missing CLBD balance")?;
        let closing_available = if let Some((day, amount)) = balance(s, "CLAV")? {
            ensure!(
                day == closing_day,
                "closing available balance date differs from closing ledger date"
            );
            Some(amount)
        } else {
            None
        };
        let mut entries = Vec::new();
        for n in s.children().filter(|n| n.has_tag_name((XMLNS, "Ntry"))) {
            ensure!(
                value(n, &["Sts", "Cd"])? == "BOOK",
                "statement contains an unbooked entry"
            );
            child(n, "BkTxCd")?;
            let has_value_day = n.children().any(|c| c.has_tag_name((XMLNS, "ValDt")));
            entries.push(Entry {
                reference: value(n, &["AcctSvcrRef"])?.to_owned(),
                booking: value(n, &["BookgDt", "Dt"])?.to_owned(),
                value: if has_value_day {
                    Some(value(n, &["ValDt", "Dt"])?.to_owned())
                } else {
                    None
                },
                amount: signed(n)?,
                transaction_refs: transaction_refs(n)?,
                batch_entry: n
                    .children()
                    .filter(|d| d.has_tag_name((XMLNS, "NtryDtls")))
                    .any(|d| d.children().any(|b| b.has_tag_name((XMLNS, "Btch")))),
            });
        }
        Ok(Self {
            name: value(s, &["Id"])?.into(),
            sequence: value(s, &["ElctrncSeqNb"])?.parse()?,
            opening_day,
            opening,
            closing_day,
            closing,
            closing_available,
            entries,
        })
    }

    // Bank references use the same printable document-key alphabet as manual bank lines.
    fn validate(&self, import_date: &str) -> Result<()> {
        store::key(&self.name)?;
        ensure!(self.sequence > 0, "invalid statement sequence");
        let opening = store::date(&self.opening_day)?;
        let closing = store::date(&self.closing_day)?;
        ensure!(
            opening <= closing && closing <= store::date(import_date)?,
            "statement dates do not fit the import date"
        );
        let mut refs = BTreeSet::new();
        let mut net = i128::from(self.opening);
        for entry in &self.entries {
            store::key(&entry.reference)?;
            for id in entry.transaction_refs.iter().flatten() {
                ensure!(
                    (1..=35).contains(&id.chars().count())
                        && !id.trim().is_empty()
                        && !id.chars().any(char::is_control),
                    "invalid EndToEndId (expected 1..35 printable characters)"
                );
            }
            ensure!(
                refs.insert(&entry.reference),
                "duplicate bank entry reference {}",
                entry.reference
            );
            ensure!(
                (opening..=closing).contains(&store::date(&entry.booking)?),
                "booking date outside statement"
            );
            if let Some(day) = &entry.value {
                store::date(day)?;
            }
            ensure!(
                (1..=1_000_000_000).contains(&entry.amount.unsigned_abs()),
                "entry must be 1..1000000000 JPY"
            );
            net += i128::from(entry.amount);
        }
        ensure!(
            net == i128::from(self.closing),
            "statement closing balance is {}, opening plus entries is {net}",
            self.closing
        );
        Ok(())
    }

    fn args(&self, account: &str) -> Vec<String> {
        let mut args = vec![
            account.into(),
            self.name.clone(),
            self.sequence.to_string(),
            self.opening_day.clone(),
            self.opening.to_string(),
            self.closing_day.clone(),
            self.closing.to_string(),
        ];
        for e in &self.entries {
            args.extend([
                e.reference.clone(),
                e.booking.clone(),
                e.value.clone().unwrap_or_else(|| "-".into()),
                e.amount.to_string(),
            ]);
        }
        if let Some(amount) = self.closing_available {
            args.extend(["CLAV".into(), "V1".into(), amount.to_string()]);
        }
        if self.entries.iter().any(|e| !e.transaction_refs.is_empty()) {
            // Versioned optional suffix. The historical four-token row remains
            // byte-for-byte identical for statements without transaction details.
            args.extend(["TXREFS".into(), "V1".into()]);
            let refs: Vec<_> = self
                .entries
                .iter()
                .map(|e| (e.batch_entry, &e.transaction_refs))
                .collect();
            let json = serde_json::to_vec(&refs).expect("strings serialize as JSON");
            for chunk in json.chunks(32) {
                let mut token = String::with_capacity(chunk.len() * 2);
                for byte in chunk {
                    write!(&mut token, "{byte:02x}").expect("writing to a String");
                }
                args.push(token);
            }
        }
        args
    }

    fn from_args(args: &[&str], expected_account: &str) -> Result<Self> {
        let [
            account,
            name,
            seq,
            opening_day,
            opening,
            closing_day,
            closing,
            rows @ ..,
        ] = args
        else {
            bail!("incomplete bank statement")
        };
        // The second token of a legacy row is a booking date, never "V1".
        let separator = rows
            .chunks(4)
            .position(|r| r.starts_with(&["TXREFS", "V1"]) || r.starts_with(&["CLAV", "V1"]));
        let (rows, extra) = rows.split_at(separator.map_or(rows.len(), |i| 4 * i));
        let (closing_available, suffix) = match extra {
            ["CLAV", "V1", amount, rest @ ..] => (Some(amount.parse()?), rest),
            _ => (None, extra),
        };
        ensure!(
            *account == expected_account && rows.len().is_multiple_of(4),
            "invalid statement account or rows"
        );
        let mut entries = Vec::new();
        for [reference, booking, value, amount] in rows.as_chunks::<4>().0 {
            entries.push(Entry {
                reference: (*reference).into(),
                booking: (*booking).into(),
                value: (*value != "-").then(|| (*value).into()),
                amount: amount.parse()?,
                transaction_refs: Vec::new(),
                batch_entry: false,
            });
        }
        if !suffix.is_empty() {
            ensure!(
                suffix.starts_with(&["TXREFS", "V1"]),
                "invalid bank statement extension"
            );
            let mut bytes = Vec::new();
            for token in &suffix[2..] {
                ensure!(
                    token.len().is_multiple_of(2) && token.bytes().all(|c| c.is_ascii_hexdigit()),
                    "invalid transaction reference data"
                );
                for i in (0..token.len()).step_by(2) {
                    bytes.push(u8::from_str_radix(&token[i..i + 2], 16)?);
                }
            }
            let refs: Vec<(bool, Vec<Option<String>>)> = serde_json::from_slice(&bytes)?;
            ensure!(
                refs.len() == entries.len(),
                "transaction references do not match statement rows"
            );
            for (entry, (batch, ids)) in entries.iter_mut().zip(refs) {
                entry.batch_entry = batch;
                entry.transaction_refs = ids;
            }
        }
        Ok(Self {
            name: (*name).into(),
            sequence: seq.parse()?,
            opening_day: (*opening_day).into(),
            opening: opening.parse()?,
            closing_day: (*closing_day).into(),
            closing: closing.parse()?,
            closing_available,
            entries,
        })
    }

    fn doc_id(&self) -> String {
        format!("BS-{}-{}", self.closing_day, self.sequence)
    }
}

pub fn post_statement(tx: &Transaction<'_>, p: &Posting<'_>, args: &[&str]) -> Result<()> {
    let account = format!("{}-JPY", store::company(tx)?);
    let s = Statement::from_args(args, &account)?;
    s.validate(p.day)?;
    ensure!(
        p.id == s.doc_id(),
        "bank statement ID must be derived from its ending date and sequence"
    );
    let prior:Option<(i64,String,i64)>=tx.query_row(
        "SELECT sequence,closing_day,closing FROM bank_statements WHERE account_id=?1 ORDER BY sequence DESC LIMIT 1",
        [&account],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional()?;
    if let Some((seq, day, closing)) = prior {
        ensure!(
            seq.checked_add(1) == Some(s.sequence) && day <= s.opening_day && s.opening == closing,
            "previous statement {seq} ended on {day} at {closing} JPY; check sequence and opening balance"
        );
    }
    tx.execute(
        "INSERT INTO bank_statements(doc,account_id,statement_id,sequence,opening_day,opening,closing_day,closing) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
        params![
            p.id,
            account,
            s.name,
            s.sequence,
            s.opening_day,
            s.opening,
            s.closing_day,
            s.closing
        ],
    )?;
    if let Some(amount) = s.closing_available {
        tx.execute(
            "INSERT INTO bank_available_balances(statement, amount) VALUES (?1,?2)",
            params![p.id, amount],
        )?;
    }
    for (i, entry) in s.entries.iter().enumerate() {
        let child = format!("{}.{}", p.id, i + 1);
        let direction = if entry.amount > 0 { "IN" } else { "OUT" };
        let amount = entry.amount.abs().to_string();
        ensure!(
            store::apply(
                tx,
                &[
                    p.day,
                    &child,
                    "bank-line",
                    &entry.reference,
                    direction,
                    &amount
                ]
            )?,
            "bank entry {child} already exists"
        );
        tx.execute(
            "INSERT INTO bank_statement_rows VALUES (?1,?2,?3,?4,?5)",
            params![
                p.id,
                i64::try_from(i + 1)?,
                child,
                entry.booking,
                entry.value
            ],
        )?;
        for (index, reference) in entry.transaction_refs.iter().enumerate() {
            tx.execute(
                "INSERT INTO bank_transaction_refs(item,ordinal,end_to_end_id,batch_entry) VALUES (?1,?2,?3,?4)",
                params![child, i64::try_from(index + 1)?, reference, entry.batch_entry],
            )?;
        }
        tx.execute("INSERT INTO links VALUES (?1,?2)", [&child, p.id])?;
    }
    Ok(())
}

pub struct ImportResult {
    pub reported_available: Option<i64>,
    pub event: String,
    pub status: &'static str,
    pub document: String,
    pub summary: String,
    pub detail: String,
}

pub fn import(db: &mut Connection, day: &str, xml: &str, commit: bool) -> Result<ImportResult> {
    let account = format!("{}-JPY", store::company(db)?);
    let s = Statement::parse(xml, &account)?;
    s.validate(day)?;
    let key = s.doc_id();
    let normalized = s.args(&account);
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    // Redelivery after a close refers to the date of the first successful import.
    let prior: Option<String> = tx
        .query_row("SELECT day FROM documents WHERE id=?1", [&key], |r| {
            r.get(0)
        })
        .optional()?;
    let mut tokens = vec![prior.as_deref().unwrap_or(day), &key, "bank-statement"];
    tokens.extend(normalized.iter().map(String::as_str));
    let new = store::apply(&tx, &tokens)?;
    let event = tokens.join(" ");
    let detail = table(
        &tx,
        &format!("{REGISTER} WHERE s.doc=?1 ORDER BY r.ordinal"),
        [&key],
    )?;
    let state = if !new {
        "already imported"
    } else if commit {
        "imported"
    } else {
        "preview"
    };
    let summary = format!(
        "{state} {key} · {} · opening {} · closing {} JPY",
        s.name, s.opening, s.closing
    );
    if commit {
        tx.commit()?;
    } else {
        tx.rollback()?;
    }
    Ok(ImportResult {
        reported_available: s.closing_available,
        event,
        status: state,
        document: key,
        summary,
        detail,
    })
}

const REGISTER:&str="SELECT d.day AS imported,s.doc AS statement,s.sequence,s.statement_id,s.opening_day,s.opening AS opening_JPY,
    s.closing_day,s.closing AS closing_JPY,r.doc AS item,r.booking_day,r.value_day,b.bank_ref,b.amount AS signed_JPY,
    (SELECT json_group_array(x.end_to_end_id ORDER BY x.ordinal) FROM bank_transaction_refs x WHERE x.item=r.doc) AS transaction_refs,
    EXISTS(SELECT 1 FROM bank_transaction_refs x WHERE x.item=r.doc AND x.batch_entry=1) AS reported_batch
    FROM bank_statements s JOIN documents d ON d.id=s.doc LEFT JOIN bank_statement_rows r ON r.statement=s.doc
    LEFT JOIN bank_lines b ON b.doc=r.doc";

pub fn register(db: &Connection, day: &str) -> Result<String> {
    table(
        db,
        &format!("{REGISTER} WHERE d.day<=?1 ORDER BY s.sequence,r.ordinal"),
        [day],
    )
}
