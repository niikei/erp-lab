-- A missing row means no closing available balance was retained from the bank.
CREATE TABLE bank_available_balances (
    statement TEXT PRIMARY KEY REFERENCES bank_statements(doc),
    amount INTEGER NOT NULL
) STRICT;
PRAGMA user_version=28;
