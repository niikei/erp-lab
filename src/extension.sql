INSERT INTO accounts VALUES ('2400','Warranty provision','liability'),('5120','Warranty expense','expense');
CREATE TABLE extension_documents (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 ledger TEXT NOT NULL CHECK(ledger='MG')
) STRICT;
CREATE TABLE extension_lines (
 doc TEXT NOT NULL REFERENCES extension_documents(doc), ordinal INTEGER NOT NULL,
 account TEXT NOT NULL REFERENCES accounts(code), amount INTEGER NOT NULL CHECK(amount<>0),
 PRIMARY KEY(doc,ordinal)
) STRICT;
CREATE INDEX extension_by_account ON extension_lines(account);
CREATE TABLE extension_reversals (
 original TEXT PRIMARY KEY REFERENCES extension_documents(doc),
 reversal TEXT NOT NULL UNIQUE REFERENCES extension_documents(doc)
) STRICT;
-- Both ledgers together must fit the INTEGER turnover bound of a management report.
CREATE TRIGGER reserve_extension_debit AFTER INSERT ON extension_lines WHEN NEW.amount>0
BEGIN
 UPDATE capacity SET debit_remaining=debit_remaining-NEW.amount WHERE singleton=1 AND debit_remaining>=NEW.amount;
 SELECT CASE WHEN changes()=0 THEN RAISE(ABORT,'ledger turnover limit exceeded') END;
END;
CREATE VIEW ledger_lines AS
 SELECT '0L' AS ledger,doc,ordinal,account,amount FROM lines UNION ALL
 SELECT 'MG',doc,ordinal,account,amount FROM extension_lines;
PRAGMA user_version=13;
