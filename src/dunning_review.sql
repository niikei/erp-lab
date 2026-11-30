-- The caller defines outstanding as the open items at ?1 (the key date).
credits AS (
 SELECT party,-sum(amount) AS credit FROM outstanding
 WHERE account='1100' AND amount<0 GROUP BY party
), controls AS (
 SELECT c.*,row_number() OVER (PARTITION BY c.origin ORDER BY d.seq DESC) AS rn
 FROM dunning_controls c JOIN documents d ON d.id=c.doc WHERE d.day<=?1
), notices AS (
 SELECT r.origin,r.level,n.doc,d.day,row_number() OVER (PARTITION BY r.origin ORDER BY d.seq DESC) AS rn
 FROM dunning_notices n JOIN documents d ON d.id=n.doc
 JOIN dunning_rows r ON r.proposal=n.proposal WHERE d.day<=?1 AND r.disposition='eligible'
), base AS (
 SELECT o.party,o.doc AS item,m.origin,m.due,o.amount AS outstanding_JPY,
 coalesce(c.credit,0) AS credit_JPY,CAST(julianday(?1)-julianday(m.due) AS INTEGER) AS days_overdue,
 n.doc AS previous_notice,n.day AS last_day,coalesce(n.level,0) AS previous_level,
 CASE WHEN h.blocked=1 THEN h.doc END AS block_doc,
 EXISTS(SELECT 1 FROM fx_invoices f WHERE f.doc=m.origin) AS foreign_invoice
 FROM outstanding o JOIN maturities m ON m.doc=o.doc
 LEFT JOIN credits c ON c.party=o.party LEFT JOIN controls h ON h.origin=m.origin AND h.rn=1
 LEFT JOIN notices n ON n.origin=m.origin AND n.rn=1 WHERE o.account='1100' AND o.amount>0
), stages AS (
 SELECT *,CASE WHEN days_overdue>=35 THEN 3 WHEN days_overdue>=21 THEN 2
 WHEN days_overdue>=7 THEN 1 ELSE 0 END AS stage FROM base
)
SELECT party,item,origin,due,outstanding_JPY,credit_JPY,days_overdue,min(stage,previous_level+1) AS level,
 previous_notice,block_doc,CASE
 WHEN foreign_invoice THEN 'foreign-review'
 WHEN block_doc IS NOT NULL THEN 'item-block'
 WHEN credit_JPY>0 THEN 'review-credit'
 WHEN stage=0 THEN 'within-grace'
 WHEN julianday(?1)-julianday(last_day)<14 THEN 'interval'
 WHEN stage<=previous_level THEN 'level-already-issued'
 ELSE 'eligible' END AS disposition
FROM stages
