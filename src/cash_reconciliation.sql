CREATE TABLE cash_flow_matches (
    doc TEXT PRIMARY KEY REFERENCES documents(id),
    payment TEXT NOT NULL REFERENCES transfer_payments(doc),
    statement_item TEXT NOT NULL REFERENCES bank_statement_rows(doc)
) STRICT;
CREATE INDEX cash_flow_payment ON cash_flow_matches(payment);
CREATE INDEX cash_flow_statement ON cash_flow_matches(statement_item);
CREATE TABLE cash_flow_resets (
    doc TEXT PRIMARY KEY REFERENCES documents(id),
    match_id TEXT NOT NULL UNIQUE REFERENCES cash_flow_matches(doc)
) STRICT;
PRAGMA user_version=29;
