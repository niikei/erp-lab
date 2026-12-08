use crate::{ledger::Ledger, store, year_end::fiscal_balances};
use anyhow::{Context, Result, ensure};
use rusqlite::Connection;
use serde::Deserialize;
use std::{
    collections::{BTreeMap, BTreeSet},
    fmt::Write,
};

pub const INDUSTRIAL: &str = include_str!("../config/industrial-fsv.json");

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Version {
    id: String,
    items: Vec<Item>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Item {
    id: String,
    label: String,
    section: Section,
    #[serde(default)]
    both: Vec<String>,
    #[serde(default)]
    debit: Vec<String>,
    #[serde(default)]
    credit: Vec<String>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Section {
    Asset,
    Claim,
    Revenue,
    Expense,
}

impl Section {
    fn nominal(self) -> bool {
        matches!(self, Self::Revenue | Self::Expense)
    }
    fn displayed(self, signed: i128) -> i128 {
        match self {
            Self::Asset | Self::Expense => signed,
            Self::Claim | Self::Revenue => -signed,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Asset => "asset",
            Self::Claim => "claim",
            Self::Revenue => "revenue",
            Self::Expense => "expense",
        }
    }
}

struct Evaluated {
    version: Version,
    totals: Vec<i128>,
    mapping: String,
    missing: Vec<String>,
    prior_profit: i128,
    year_profit: i128,
}

struct Row<'a> {
    section: &'static str,
    node: &'a str,
    label: &'a str,
    amount: i128,
}

fn evaluate(
    db: &Connection,
    day: &str,
    ledger: Ledger,
    raw: &str,
    with_map: bool,
) -> Result<Evaluated> {
    store::date(day)?;
    let version: Version =
        serde_json::from_str(raw).context("invalid financial statement version")?;
    store::key(&version.id)?;
    let accounts = fiscal_balances(db, day, ledger)?;
    let classes: BTreeMap<_, _> = accounts
        .iter()
        .map(|a| (a.code.as_str(), a.nominal()))
        .collect();
    let mut assignment = BTreeMap::new();
    let mut ids = BTreeSet::new();
    for (index, item) in version.items.iter().enumerate() {
        store::key(&item.id)?;
        ensure!(
            ids.insert(&item.id) && !item.id.starts_with("SYS."),
            "duplicate or reserved FSV node {}",
            item.id
        );
        ensure!(
            !item.label.trim().is_empty() && !item.label.chars().any(char::is_control),
            "invalid label on {}",
            item.id
        );
        for (credit, codes) in [(false, &item.debit), (true, &item.credit)] {
            for code in item.both.iter().chain(codes) {
                let nominal = classes
                    .get(code.as_str())
                    .with_context(|| format!("unknown G/L account {code} on {}", item.id))?;
                ensure!(
                    *nominal == item.section.nominal(),
                    "incompatible balance sheet or P&L assignment for {code}"
                );
                ensure!(
                    assignment.insert((code.as_str(), credit), index).is_none(),
                    "multiple {} assignments for {code}",
                    if credit { "credit" } else { "debit" }
                );
            }
        }
    }
    let mut totals = vec![0_i128; version.items.len()];
    let mut mapping = String::from(
        "version\tcode\taccount\tsigned_JPY\tdebit_node\tcredit_node\tselected_node\n",
    );
    let (mut prior_profit, mut year_profit) = (0, 0);
    let mut missing = Vec::new();
    for a in &accounts {
        let amount = a.closing();
        let debit = assignment.get(&(a.code.as_str(), false));
        let credit = assignment.get(&(a.code.as_str(), true));
        let selected = if amount < 0 { credit } else { debit };
        let id = |i: Option<&usize>| i.map_or("UNASSIGNED", |n| version.items[*n].id.as_str());
        if with_map {
            writeln!(
                mapping,
                "{}\t{}\t{}\t{amount}\t{}\t{}\t{}",
                version.id,
                a.code,
                a.name,
                id(debit),
                id(credit),
                id(selected)
            )?;
        }
        if debit.is_none() || credit.is_none() {
            missing.push(a.code.clone());
        }
        if let Some(index) = selected {
            totals[*index] += amount;
        }
        if a.nominal() {
            prior_profit -= a.prior;
            year_profit -= amount;
        }
    }
    Ok(Evaluated {
        version,
        totals,
        mapping,
        missing,
        prior_profit,
        year_profit,
    })
}

impl Evaluated {
    fn rows(&self) -> Result<Vec<Row<'_>>> {
        ensure!(
            self.missing.is_empty(),
            "{} has unassigned accounts ({}); inspect the map of debit and credit assignments",
            self.version.id,
            self.missing.join(", ")
        );
        let prior_profit = self.prior_profit;
        let year_profit = self.year_profit;
        let mut rows = Vec::with_capacity(self.version.items.len() + 5);
        let (mut assets, mut claims, mut pnl) = (0, 0, 0);
        for (item, &signed) in self.version.items.iter().zip(&self.totals) {
            let amount = item.section.displayed(signed);
            rows.push(Row {
                section: item.section.name(),
                node: &item.id,
                label: &item.label,
                amount,
            });
            match item.section {
                Section::Asset => assets += amount,
                Section::Claim => claims += amount,
                Section::Revenue | Section::Expense => pnl -= signed,
            }
        }
        let total_claims = claims + prior_profit + year_profit;
        ensure!(
            assets == total_claims && pnl == year_profit,
            "financial statement totals disagree with the fiscal trial balance"
        );
        for (section, node, label, value) in [
            (
                "claim",
                "SYS.BF",
                "Retained earnings brought forward",
                prior_profit,
            ),
            (
                "claim",
                "SYS.CY",
                "Profit for the current fiscal year",
                year_profit,
            ),
            ("total", "SYS.A", "Assets", assets),
            ("total", "SYS.C", "Liabilities and equity", total_claims),
            ("total", "SYS.PL", "Profit for the current fiscal year", pnl),
        ] {
            rows.push(Row {
                section,
                node,
                label,
                amount: value,
            });
        }
        Ok(rows)
    }
}

pub fn render(
    db: &Connection,
    day: &str,
    ledger: Ledger,
    raw: &str,
    mapping: bool,
) -> Result<String> {
    let result = evaluate(db, day, ledger, raw, mapping)?;
    if mapping {
        return Ok(result.mapping);
    }
    let mut text = String::from("version\tsection\tnode\tlabel\tamount_JPY\n");
    for r in result.rows()? {
        writeln!(
            text,
            "{}\t{}\t{}\t{}\t{}",
            result.version.id, r.section, r.node, r.label, r.amount
        )?;
    }
    Ok(text)
}

/// Both actuals use the same FSV. Account assignments and fiscal earnings are
/// evaluated independently at the two dates, before taking the difference.
pub fn compare(
    db: &Connection,
    day: &str,
    ledger: Ledger,
    other_day: &str,
    other_ledger: Ledger,
) -> Result<String> {
    let current = evaluate(db, day, ledger, INDUSTRIAL, false)?;
    let other = evaluate(db, other_day, other_ledger, INDUSTRIAL, false)?;
    let mut text = String::from(
        "version\tsection\tnode\tlabel\treporting_JPY\tcomparison_JPY\tdifference_JPY\n",
    );
    for (a, b) in current.rows()?.into_iter().zip(other.rows()?) {
        writeln!(
            text,
            "{}\t{}\t{}\t{}\t{}\t{}\t{}",
            current.version.id,
            a.section,
            a.node,
            a.label,
            a.amount,
            b.amount,
            a.amount - b.amount
        )?;
    }
    Ok(text)
}
