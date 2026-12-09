-- One training run pays one released request in the payer's JPY ledger.
INSERT INTO accounts VALUES ('2185','Outgoing bank transfer clearing','liability');
CREATE TABLE transfer_payments (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  request_id TEXT NOT NULL UNIQUE,
  release_day TEXT NOT NULL,
  due_day TEXT NOT NULL,
  run_day TEXT NOT NULL,
  run_id TEXT NOT NULL,
  receiver TEXT NOT NULL,
  UNIQUE(run_day,run_id)
) STRICT;
CREATE TABLE transfer_debits (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  payment TEXT NOT NULL UNIQUE REFERENCES transfer_payments(doc),
  statement_item TEXT NOT NULL UNIQUE REFERENCES bank_statement_rows(doc)
) STRICT;
PRAGMA user_version=27;
