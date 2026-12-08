use crate::{
    practice,
    store::{self, Posting},
};
use anyhow::{Result, bail, ensure};
use rusqlite::{OptionalExtension, params};

pub const HISTORY: &str = "
WITH actions(event,submission,status,reason,journal) AS (
  SELECT doc,doc,'Submitted',NULL,NULL FROM verification_submissions
  UNION ALL SELECT doc,submission,status,reason,journal FROM verification_decisions
)
SELECT s.request, d.id AS event, d.day AS action_day, s.doc AS submission,
       a.status, s.requester, s.processor, s.posting_day, s.reference,
       s.document_day, s.line_args, a.reason, a.journal
FROM actions a JOIN documents d ON d.id=a.event
JOIN verification_submissions s ON s.doc=a.submission
WHERE d.day<=?1 ORDER BY d.seq";

fn submit(p: &Posting<'_>, previous: Option<&str>, args: &[&str]) -> Result<()> {
    let [
        requester,
        processor,
        posting_day,
        reference,
        document_day,
        lines @ ..,
    ] = args
    else {
        bail!(
            "expected REQUESTER PROCESSOR POSTING_DATE REFERENCE DOCUMENT_DATE and journal lines"
        );
    };
    ensure!(
        requester != processor
            && [requester, processor]
                .iter()
                .all(|name| name.bytes().all(|c| !c.is_ascii_lowercase())),
        "use distinct uppercase requester and processor IDs"
    );
    ensure!(
        store::date(posting_day)? <= store::date(p.day)?,
        "posting date follows the request date"
    );
    let request = if let Some(decision) = previous {
        let prior: Option<(String, String, String)> = p.db.query_row(
            "SELECT s.request,s.requester,r.status FROM verification_decisions r JOIN verification_submissions s ON s.doc=r.submission
             WHERE r.doc=?1 AND NOT EXISTS(SELECT 1 FROM verification_submissions newer
              JOIN documents n ON n.id=newer.doc JOIN documents old ON old.id=s.doc
              WHERE newer.request=s.request AND n.seq>old.seq)",
            [decision],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        ).optional()?;
        let (request, author, status) = prior
            .ok_or_else(|| anyhow::anyhow!("select the latest rejected or failed decision"))?;
        ensure!(
            author == *requester && matches!(status.as_str(), "Failed" | "Rejected"),
            "only the original requester may resubmit a rejected or failed entry"
        );
        p.link(decision)?;
        request
    } else {
        p.id.to_owned()
    };
    // Apply the same journal validation and cost-center checks inside the
    // surrounding transaction, then discard every simulated posting line.
    p.db.execute_batch("SAVEPOINT review_input")?;
    let proposed = Posting {
        db: p.db,
        id: p.id,
        day: posting_day,
    };
    let valid = (|| -> Result<()> {
        practice::journal(&proposed, reference, document_day, lines)?;
        proposed.check_balance()
    })();
    p.db.execute_batch("ROLLBACK TO review_input; RELEASE review_input")?;
    valid?;
    p.db.execute(
        "INSERT INTO verification_submissions(doc,request,requester,processor,posting_day,reference,document_day,line_args)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
        params![p.id,request,requester,processor,posting_day,reference,document_day,lines.join(" ")],
    )?;
    Ok(())
}

fn decide(p: &Posting<'_>, submission: &str, actor: &str, rejection: Option<&str>) -> Result<()> {
    let (assigned, posting_day, reference, document_day, lines): (String, String, String, String, String) = p.db.query_row(
        "SELECT processor,posting_day,reference,document_day,line_args FROM verification_submissions s
         WHERE doc=?1 AND NOT EXISTS(SELECT 1 FROM verification_decisions WHERE submission=s.doc)",
         [submission],
         |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
    ).optional()?
         .ok_or_else(||anyhow::anyhow!("no submitted entry awaiting this decision"))?;
    ensure!(
        assigned == actor,
        "only the assigned processor may decide this submission"
    );
    let mut journal = None;
    let (status, reason) = if let Some(reason) = rejection {
        ("Rejected", reason)
    } else {
        let closed: bool = p.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM periods WHERE last_day>=?1)",
            [&posting_day],
            |r| r.get(0),
        )?;
        let duplicate: bool = p.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM vouchers WHERE series='journal' AND party=?1 AND reference=?2)",
            params![store::company(p.db)?, reference],
            |r| r.get(0),
        )?;
        if closed {
            ("Failed", "PERIOD-CLOSED")
        } else if duplicate {
            ("Failed", "DUPLICATE-REFERENCE")
        } else {
            let id = format!("{}.GL", p.id);
            store::key(&id)?;
            let arguments = format!("{reference} {document_day} {lines}");
            p.db.execute(
                "INSERT INTO documents(id,day,kind,arguments) VALUES (?1,?2,'journal',?3)",
                params![id, posting_day, arguments],
            )?;
            let posting = Posting {
                db: p.db,
                id: &id,
                day: &posting_day,
            };
            practice::journal(
                &posting,
                &reference,
                &document_day,
                &lines.split_whitespace().collect::<Vec<_>>(),
            )?;
            posting.check_balance()?;
            posting.link(p.id)?;
            journal = Some(id);
            ("Posted", "")
        }
    };
    p.link(submission)?;
    p.db.execute(
        "INSERT INTO verification_decisions(doc,submission,status,reason,journal) VALUES (?1,?2,?3,?4,?5)",
        params![p.id,submission,status,reason,journal],
    )?;
    Ok(())
}

pub fn apply(p: &Posting<'_>, kind: &str, args: &[&str]) -> Result<()> {
    match (kind, args) {
        ("verify-submit", args) => submit(p, None, args),
        ("verify-resubmit", [decision, args @ ..]) => submit(p, Some(decision), args),
        ("verify-reject", [submission, actor, reason]) => {
            decide(p, submission, actor, Some(reason))
        }
        ("verify-approve", [submission, actor]) => decide(p, submission, actor, None),
        _ => bail!("wrong arguments for {kind}; run erp help"),
    }
}
