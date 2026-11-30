CREATE TABLE bank_statements (
    doc TEXT PRIMARY KEY REFERENCES documents(id),
    account_id TEXT NOT NULL, statement_id TEXT NOT NULL,
    sequence INTEGER NOT NULL CHECK(sequence>0),
    opening_day TEXT NOT NULL, opening INTEGER NOT NULL,
    closing_day TEXT NOT NULL, closing INTEGER NOT NULL,
    UNIQUE(account_id,statement_id), UNIQUE(account_id,sequence)
) STRICT;
CREATE TABLE bank_statement_rows (
    statement TEXT NOT NULL REFERENCES bank_statements(doc),
    ordinal INTEGER NOT NULL CHECK(ordinal>0),
    doc TEXT NOT NULL UNIQUE REFERENCES bank_lines(doc),
    booking_day TEXT NOT NULL, value_day TEXT,
    PRIMARY KEY(statement,ordinal)
) STRICT;
PRAGMA user_version=16;
