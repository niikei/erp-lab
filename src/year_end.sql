INSERT INTO accounts VALUES ('2300','Accrued expenses','liability');
CREATE TABLE expense_accruals (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 party TEXT NOT NULL, service_ref TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
 planned_reversal TEXT NOT NULL,
 UNIQUE(party,service_ref)
) STRICT;
CREATE TABLE accrual_reversals (
 accrual TEXT PRIMARY KEY REFERENCES expense_accruals(doc), doc TEXT NOT NULL REFERENCES documents(id)
) STRICT;
CREATE TABLE accrual_matches (
 accrual TEXT PRIMARY KEY REFERENCES expense_accruals(doc), invoice TEXT NOT NULL UNIQUE REFERENCES vouchers(doc),
 doc TEXT NOT NULL UNIQUE REFERENCES documents(id)
) STRICT;
PRAGMA user_version=12;
