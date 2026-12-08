-- Closing dates and ledger dates are compared at day end. The receipt and
-- matching cutoff is the inquiry date, so later deliveries cannot leak back.
WITH RECURSIVE days(day, ordinal) AS (
    SELECT ?1, 1
    UNION ALL
    SELECT date(day, '-1 day'), ordinal + 1 FROM days
    WHERE ordinal < 14 AND day > '0001-01-01'
), received AS (
    SELECT s.*, d.day AS received_on
    FROM bank_statements s JOIN documents d ON d.id = s.doc
    WHERE d.day <= ?1 AND s.closing_day BETWEEN (SELECT min(day) FROM days) AND ?1
), endings AS (
    SELECT closing_day, max(sequence) AS last_sequence, count(*) AS files
    FROM received GROUP BY closing_day
), active AS ({active}), items AS (
    SELECT s.closing_day, count(r.doc) AS item_count, count(a.doc) AS matched_count
    FROM received s LEFT JOIN bank_statement_rows r ON r.statement = s.doc
    LEFT JOIN active a ON a.statement = r.doc GROUP BY s.closing_day
)
SELECT days.day AS closing_day, coalesce(e.files, 0) AS statements,
       s.statement_id AS last_statement, s.received_on, s.closing AS closing_JPY,
       (SELECT coalesce(sum(l.amount), 0) FROM lines l JOIN documents d ON d.id = l.doc
        WHERE l.account = '1000' AND d.day <= days.day) AS ledger_JPY,
       i.item_count, i.matched_count
FROM days
LEFT JOIN endings e ON e.closing_day = days.day
LEFT JOIN received s ON s.closing_day = days.day AND s.sequence = e.last_sequence
LEFT JOIN items i ON i.closing_day = days.day
ORDER BY days.day DESC
