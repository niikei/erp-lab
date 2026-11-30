-- ?1 is the key date. The caller supplies the open-item relation as open_items.
-- A receipt with a recorded reference never falls back to another invoice.
, receipts AS (
    SELECT o.doc, o.party, -o.amount AS face, l.source AS reference
    FROM open_items o
    JOIN documents d ON d.id = o.doc AND d.kind = 'cash'
    LEFT JOIN links l ON l.doc = o.doc
    WHERE o.account = '1100' AND o.amount < 0
), invoices AS (
    SELECT o.doc, o.party, o.amount
    FROM open_items o
    WHERE o.account = '1100' AND o.amount > 0
      AND NOT EXISTS (SELECT 1 FROM fx_invoices f WHERE f.doc = o.doc)
), edges AS (
    SELECT r.doc AS receipt, i.doc AS invoice,
           count(*) OVER (PARTITION BY r.doc) AS invoice_count,
           count(*) OVER (PARTITION BY i.doc) AS receipt_count
    FROM receipts r
    JOIN invoices i ON i.party = r.party AND i.amount = r.face
                   AND (r.reference IS NULL OR i.doc = r.reference)
)
SELECT r.party, r.doc AS receipt, r.face AS received_JPY, r.reference AS advice_reference,
       ref.amount AS referenced_open_JPY, e.invoice AS candidate_invoice,
       coalesce(e.invoice_count, 0) AS invoice_count, coalesce(e.receipt_count, 0) AS receipt_count,
       CASE
         WHEN e.invoice IS NULL AND r.reference IS NULL THEN 'no-exact-amount'
         WHEN e.invoice IS NULL AND ref.doc IS NULL THEN 'reference-not-open'
         WHEN e.invoice IS NULL THEN 'reference-difference'
         WHEN e.invoice_count > 1 THEN 'several-invoices'
         WHEN e.receipt_count > 1 THEN 'competing-receipts'
         WHEN r.reference IS NULL THEN 'amount-only'
         ELSE 'reference-and-amount'
       END AS match_basis
FROM receipts r
LEFT JOIN invoices ref ON ref.doc = r.reference AND ref.party = r.party
LEFT JOIN edges e ON e.receipt = r.doc
ORDER BY r.party, r.doc, e.invoice
