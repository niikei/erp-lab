WITH quantities AS (
 SELECT a.receipt,sum(a.received) AS received,sum(a.invoiced) AS invoiced,sum(a.maintained) AS maintained
 FROM grir_activity a JOIN documents d ON d.id=a.doc WHERE d.day<=?1 GROUP BY a.receipt
)
SELECT q.receipt,r.po,o.vendor,o.sku,q.received,q.invoiced,q.maintained,
 q.received-q.invoiced-q.maintained AS outstanding,t.unit_price AS order_unit_JPY,
 (q.received-q.invoiced-q.maintained)*t.unit_price AS pending_invoice_JPY
FROM quantities q JOIN receipts r ON r.doc=q.receipt JOIN purchases o ON o.doc=r.po
JOIN purchase_terms t ON t.po=o.doc ORDER BY r.po,q.receipt
