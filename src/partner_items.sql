-- End-of-day view. A reset restores the consumed items, but withdraws the
-- residual item that the original clearing created.
WITH resets_to_date AS (
  SELECT z.clearing, d.id, d.day, d.seq
  FROM resets z JOIN documents d ON d.id=z.doc
  WHERE d.day<=?1
), active_clearing AS (
  SELECT c.item, d.id, d.day
  FROM cleared_items c JOIN documents d ON d.id=c.clearing
  WHERE d.day<=?1 AND NOT EXISTS (
    SELECT 1 FROM resets_to_date r WHERE r.clearing=c.clearing
  )
), reset_history AS (
  SELECT c.item, r.id, r.day, r.clearing,
         row_number() OVER (PARTITION BY c.item ORDER BY r.seq DESC) AS latest
  FROM cleared_items c JOIN resets_to_date r ON r.clearing=c.clearing
)
SELECT i.doc, d.day AS posting_date, i.account, i.party, i.amount AS signed_JPY,
       v.reference, m.due,
       CASE WHEN w.id IS NOT NULL THEN 'withdrawn'
            WHEN a.id IS NOT NULL THEN 'cleared' ELSE 'open' END AS status,
       a.id AS clearing, a.day AS clearing_date,
       coalesce(w.id,r.id) AS last_reset, coalesce(w.day,r.day) AS reset_date,
       coalesce(w.clearing,r.clearing) AS reset_target
FROM items i JOIN documents d ON d.id=i.doc
LEFT JOIN vouchers v ON v.doc=i.doc
LEFT JOIN maturities m ON m.doc=i.doc
LEFT JOIN active_clearing a ON a.item=i.doc
LEFT JOIN resets_to_date w ON w.clearing=i.doc
LEFT JOIN reset_history r ON r.item=i.doc AND r.latest=1
WHERE d.day<=?1
ORDER BY i.account,i.party,d.day,d.seq
