-- Net change is always debit minus credit. A negative reversal deducts the
-- original amount from its original turnover side, including across year end.
CREATE VIEW posting_figures AS
SELECT l.ledger, d.day, d.id AS doc, d.kind, d.seq, l.ordinal, l.account, l.amount,
       CASE WHEN d.kind = 'negative-reverse' THEN min(l.amount, 0)
            ELSE max(l.amount, 0) END AS debit_figure,
       CASE WHEN d.kind = 'negative-reverse' THEN min(-l.amount, 0)
            ELSE max(-l.amount, 0) END AS credit_figure
FROM ledger_lines l JOIN documents d ON d.id = l.doc;
PRAGMA user_version=18;
