-- Loan principal, interest receivable/payable and cash settle independently.
INSERT INTO accounts VALUES
 ('1161','Intercompany interest receivable','asset'), ('2161','Intercompany interest payable','liability'),
 ('4100','Intercompany interest income','revenue'), ('5600','Intercompany interest expense','expense');
CREATE TABLE pool_rates (
 doc TEXT PRIMARY KEY REFERENCES documents(id), loan TEXT NOT NULL REFERENCES documents(id),
 effective TEXT NOT NULL, bp INTEGER NOT NULL CHECK(bp>=0), UNIQUE(loan,effective)
) STRICT;
CREATE TABLE pool_interest (
 doc TEXT PRIMARY KEY REFERENCES documents(id), loan TEXT NOT NULL REFERENCES documents(id),
 first_day TEXT NOT NULL, until_day TEXT NOT NULL CHECK(first_day<until_day),
 amount INTEGER NOT NULL CHECK(amount>=0)
) STRICT;
CREATE INDEX pool_interest_by_loan ON pool_interest(loan,first_day,until_day);
CREATE TABLE pool_interest_settlements (
 doc TEXT PRIMARY KEY REFERENCES documents(id), accrual TEXT NOT NULL REFERENCES pool_interest(doc),
 amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE INDEX pool_interest_by_accrual ON pool_interest_settlements(accrual);
PRAGMA user_version=24;
