//! Small, fictitious QAS user buffers for the ABAP authorization exercises.
use anyhow::{Result, bail, ensure};
use serde::Serialize;

#[derive(Serialize)]
pub struct CompanyAuthorization {
    pub id: &'static str,
    pub companies: &'static [&'static str],
    pub activities: &'static [&'static str],
}

#[derive(Serialize)]
pub struct UserBuffer {
    pub user: &'static str,
    pub transactions: &'static [&'static str],
    pub accounting: &'static [CompanyAuthorization],
}

const USERS: &[UserBuffer] = &[
    UserBuffer {
        user: "MIKA",
        transactions: &["FB01", "FB02", "FB03"],
        accounting: &[
            CompanyAuthorization {
                id: "PLANT-DISPLAY",
                companies: &["L001"],
                activities: &["03"],
            },
            CompanyAuthorization {
                id: "HQ-CHANGE",
                companies: &["H001"],
                activities: &["02"],
            },
        ],
    },
    UserBuffer {
        user: "REN",
        transactions: &["FB03"],
        accounting: &[CompanyAuthorization {
            id: "GROUP-DISPLAY",
            companies: &["L001", "H001"],
            activities: &["03"],
        }],
    },
    UserBuffer {
        user: "AKI",
        transactions: &["FB03"],
        accounting: &[],
    },
];

pub fn buffer(user: &str) -> Result<&'static UserBuffer> {
    USERS
        .iter()
        .find(|b| b.user == user)
        .ok_or_else(|| anyhow::anyhow!("select QAS user MIKA, REN or AKI"))
}

#[derive(Serialize)]
pub struct Check {
    pub object: &'static str,
    pub fields: Vec<(&'static str, String)>,
    pub matched: Option<&'static str>,
}

pub fn check(user: &str, transaction: &str, company: &str) -> Result<Vec<Check>> {
    let buffer = buffer(user)?;
    ensure!(
        matches!(company, "L001" | "H001"),
        "select company L001 or H001"
    );
    let activity = match transaction {
        "FB01" => "01",
        "FB02" => "02",
        "FB03" => "03",
        _ => bail!("select transaction FB01, FB02 or FB03"),
    };
    let may_start = buffer.transactions.contains(&transaction);
    let mut checks = vec![Check {
        object: "S_TCODE",
        fields: vec![("TCD", transaction.to_owned())],
        matched: may_start.then_some("START"),
    }];
    if may_start {
        let matched = buffer.accounting.iter().find(|grant| {
            grant.companies.contains(&company) && grant.activities.contains(&activity)
        });
        checks.push(Check {
            object: "F_BKPF_BUK",
            fields: vec![
                ("BUKRS", company.to_owned()),
                ("ACTVT", activity.to_owned()),
            ],
            matched: matched.map(|g| g.id),
        });
    }
    Ok(checks)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn all_fields_must_match_one_authorization() {
        for (company, transaction, accepted) in [
            ("L001", "FB03", true),
            ("L001", "FB02", false),
            ("H001", "FB03", false),
            ("H001", "FB02", true),
            ("L001", "FB01", false),
            ("H001", "FB01", false),
        ] {
            let checks = check("MIKA", transaction, company).unwrap();
            assert_eq!(checks.len(), 2);
            assert_eq!(checks[1].matched.is_some(), accepted);
        }
        let denied = check("REN", "FB02", "H001").unwrap();
        assert_eq!(denied.len(), 1);
        assert!(denied[0].matched.is_none());
        for company in ["L001", "H001"] {
            assert_eq!(
                check("REN", "FB03", company).unwrap()[1].matched,
                Some("GROUP-DISPLAY")
            );
            assert!(check("AKI", "FB03", company).unwrap()[1].matched.is_none());
        }
        assert!(check("UNKNOWN", "FB03", "L001").is_err());
        assert!(check("MIKA", "INVALID", "L001").is_err());
        assert!(check("MIKA", "FB03", "INVALID").is_err());
    }
}
