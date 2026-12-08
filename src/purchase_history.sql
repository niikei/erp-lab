SELECT r.po, d.day, a.doc, d.kind, a.receipt, a.received, a.invoiced, a.maintained,
       sum(a.received - a.invoiced - a.maintained) OVER (
           PARTITION BY a.receipt ORDER BY d.day, d.seq ROWS UNBOUNDED PRECEDING
       ) AS receipt_outstanding,
       (a.received - a.invoiced - a.maintained) * t.unit_price AS grir_credit_change_JPY,
       b.net_amount AS invoice_net_JPY,
       b.net_amount - a.invoiced * t.unit_price AS variance_JPY,
       coalesce(c.reason, '') AS initial_block
FROM grir_activity a
JOIN documents d ON d.id = a.doc
JOIN receipts r ON r.doc = a.receipt
JOIN purchase_terms t ON t.po = r.po
LEFT JOIN supplier_bills b ON b.doc = a.doc
LEFT JOIN payment_controls c ON c.doc = b.doc AND c.item = b.doc
WHERE d.day <= ?1 AND (?2 IS NULL OR r.po = ?2)
ORDER BY r.po, d.day, d.seq, a.receipt
