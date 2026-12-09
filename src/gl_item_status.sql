WITH clearing_history AS (
 SELECT m.item,m.ordinal,c.id AS clearing,c.day AS clearing_date,c.seq,
        z.id AS reset,z.day AS reset_date
 FROM gl_cleared_lines m JOIN documents c ON c.id=m.clearing AND c.day<=?1
 LEFT JOIN gl_clearing_resets r ON r.clearing=c.id
 LEFT JOIN documents z ON z.id=r.doc AND z.day<=?1
), item_history AS (
 SELECT *,row_number() OVER(PARTITION BY item,ordinal ORDER BY seq DESC) AS position
 FROM clearing_history
), item_status AS (
 SELECT f.day,f.doc,f.kind,f.ordinal,f.account,f.ledger AS storage_ledger,
        f.debit_figure AS debit_JPY,f.credit_figure AS journal_credit_JPY,
        f.amount AS debit_minus_credit,p.po,
        CASE WHEN f.account='2100' THEN
             CASE WHEN h.clearing IS NULL OR h.reset IS NOT NULL THEN 'Open' ELSE 'Cleared' END
        ELSE '' END AS status,
        CASE WHEN h.reset IS NULL THEN h.clearing END AS clearing,
        CASE WHEN h.reset IS NULL THEN h.clearing_date END AS clearing_date,
        h.reset,h.reset_date,f.seq
 FROM posting_figures f
 LEFT JOIN grir_line_assignment p ON f.account='2100' AND p.doc=f.doc
 LEFT JOIN item_history h ON h.item=f.doc AND h.ordinal=f.ordinal AND h.position=1
 WHERE f.day<=?1 AND (?2='MG' OR f.ledger='0L')
)
