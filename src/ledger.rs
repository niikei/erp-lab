use crate::{
    practice,
    store::{Posting, number},
};
use anyhow::{Result, bail, ensure};
use rusqlite::params;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Ledger {
    Base,
    Management,
}
impl Ledger {
    pub fn parse(code: &str) -> Result<Self> {
        match code {
            "0L" => Ok(Self::Base),
            "MG" => Ok(Self::Management),
            _ => bail!("unknown ledger {code}; choose 0L or MG"),
        }
    }
    pub fn figures(self) -> &'static str {
        match self {
            Self::Base => "(SELECT * FROM posting_figures WHERE ledger='0L')",
            Self::Management => "posting_figures",
        }
    }
    pub fn lines(self) -> &'static str {
        match self {
            Self::Base => "lines",
            Self::Management => "ledger_lines",
        }
    }
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("adjust", ["MG", source, reference, doc_date, lines @ ..]) => {
            ensure!(
                lines.len() >= 6 && lines.len().is_multiple_of(3),
                "enter at least two ACCOUNT D|C AMOUNT lines"
            );
            let exists: bool = p.db.query_row(
                "SELECT EXISTS(SELECT 1 FROM documents WHERE id=?1 AND id<>?2)",
                [source, &p.id],
                |r| r.get(0),
            )?;
            ensure!(exists, "adjustment requires existing source evidence");
            practice::voucher(p, "MG", &crate::store::company(p.db)?, reference, doc_date)?;
            p.db.execute("INSERT INTO extension_documents VALUES (?1,'MG')", [p.id])?;
            for (i, [account, side, amount]) in lines.as_chunks::<3>().0.iter().enumerate() {
                ensure!(
                    matches!(*account, "2400" | "4000" | "5100" | "5120"),
                    "MG adjustments accept 2400, 4000, 5100 and 5120"
                );
                let amount = number(amount)?;
                let signed = match *side {
                    "D" => amount,
                    "C" => -amount,
                    _ => bail!("expected D or C"),
                };
                p.db.execute(
                    "INSERT INTO extension_lines VALUES (?1,?2,?3,?4)",
                    params![p.id, i64::try_from(i + 1)?, account, signed],
                )?;
            }
            p.link(source)
        }
        ("reverse-adjust", [original]) => {
            let valid:bool=p.db.query_row("SELECT EXISTS(SELECT 1 FROM extension_documents h JOIN documents d ON d.id=h.doc WHERE h.doc=?1 AND d.kind='adjust')",[original],|r|r.get(0))?;
            ensure!(valid, "expected an MG adjustment");
            p.db.execute("INSERT INTO extension_documents VALUES (?1,'MG')", [p.id])?;
            p.db.execute(
                "INSERT INTO extension_reversals VALUES (?1,?2)",
                [original, &p.id],
            )?;
            p.db.execute("INSERT INTO extension_lines SELECT ?1,ordinal,account,-amount FROM extension_lines WHERE doc=?2",[&p.id,original])?;
            p.link(original)
        }
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
