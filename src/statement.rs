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

pub fn render(
    db: &Connection,
    day: &str,
    ledger: Ledger,
    raw: &str,
    mapping: bool,
) -> Result<String> {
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
    let mut text = String::from(if mapping {
        "version\tcode\taccount\tsigned_JPY\tdebit_node\tcredit_node\tselected_node\n"
    } else {
        "version\tsection\tnode\tlabel\tamount_JPY\n"
    });
    let (mut prior_profit, mut year_profit) = (0, 0);
    let mut missing = Vec::new();
    for a in &accounts {
        let amount = a.closing();
        let debit = assignment.get(&(a.code.as_str(), false));
        let credit = assignment.get(&(a.code.as_str(), true));
        let selected = if amount < 0 { credit } else { debit };
        let id = |i: Option<&usize>| i.map_or("UNASSIGNED", |n| version.items[*n].id.as_str());
        if mapping {
            writeln!(
                text,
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
            missing.push(a.code.as_str());
        }
        if let Some(index) = selected {
            totals[*index] += amount;
        }
        if a.nominal() {
            prior_profit -= a.prior;
            year_profit -= amount;
        }
    }
    if mapping {
        return Ok(text);
    }
    ensure!(
        missing.is_empty(),
        "{} has unassigned accounts ({}); inspect the map of debit and credit assignments",
        version.id,
        missing.join(", ")
    );
    let (mut assets, mut claims, mut pnl) = (0, 0, 0);
    for (item, signed) in version.items.iter().zip(totals) {
        let amount = item.section.displayed(signed);
        writeln!(
            text,
            "{}\t{}\t{}\t{}\t{amount}",
            version.id,
            item.section.name(),
            item.id,
            item.label
        )?;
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
        writeln!(text, "{}\t{section}\t{node}\t{label}\t{value}", version.id)?;
    }
    Ok(text)
}
