-- Existing statements retain their original entries. An empty detail set means
-- no transaction-level evidence was retained for that entry.
CREATE TABLE bank_transaction_refs (
    item TEXT NOT NULL REFERENCES bank_statement_rows(doc),
    batch_entry INTEGER NOT NULL CHECK(batch_entry IN (0, 1)),
    ordinal INTEGER NOT NULL CHECK(ordinal > 0),
    end_to_end_id TEXT CHECK(length(end_to_end_id) BETWEEN 1 AND 35),
    PRIMARY KEY(item, ordinal)
) STRICT;
PRAGMA user_version=22;
