latest AS (
    SELECT c.*, row_number() OVER (PARTITION BY item ORDER BY d.seq DESC) AS rn
    FROM payment_controls c JOIN documents d ON d.id=c.doc WHERE d.day<=?1
), credits AS (
    SELECT n.invoice, sum(i.amount) AS credited FROM invoice_offsets n
    JOIN outstanding i ON i.doc=n.doc GROUP BY n.invoice
)
SELECT o.doc,o.party,m.due,-o.amount-coalesce(n.credited,0) AS payable_JPY,
    CASE WHEN c.blocked=1 THEN 'blocked' WHEN m.due<=?1 THEN 'due' ELSE 'not due' END AS status,
    coalesce(c.reason,'') AS last_reason,-o.amount AS face_JPY,coalesce(n.credited,0) AS credit_JPY
FROM outstanding o
LEFT JOIN credits n ON n.invoice=o.doc
JOIN maturities m ON m.doc=o.doc
LEFT JOIN latest c ON c.item=o.doc AND c.rn=1
WHERE o.account='2000' AND o.amount<0
