-- In a balanced ledger, lifetime debit turnover is also lifetime credit turnover.
-- Keeping both representable bounds every historical account and subledger sum.
CREATE TABLE capacity (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 debit_remaining INTEGER NOT NULL CHECK(debit_remaining >= 0)
) STRICT;
INSERT INTO capacity SELECT 1,9223372036854775807-coalesce(sum(amount),0)
 FROM lines WHERE amount>0;
CREATE TRIGGER reserve_debit AFTER INSERT ON lines WHEN NEW.amount>0
BEGIN
 UPDATE capacity SET debit_remaining=debit_remaining-NEW.amount
 WHERE singleton=1 AND debit_remaining>=NEW.amount;
 SELECT CASE WHEN changes()=0 THEN RAISE(ABORT,'ledger turnover limit exceeded') END;
END;
PRAGMA user_version=3;
