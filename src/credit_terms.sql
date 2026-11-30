CREATE TABLE credit_notes (
 doc TEXT PRIMARY KEY REFERENCES items(doc),
 invoice TEXT NOT NULL REFERENCES items(doc)
) STRICT;
CREATE INDEX credit_by_invoice ON credit_notes(invoice);
CREATE TABLE discount_terms (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 invoice TEXT NOT NULL UNIQUE REFERENCES items(doc),
 baseline TEXT NOT NULL
) STRICT;
CREATE TABLE discount_tiers (
 terms TEXT NOT NULL REFERENCES discount_terms(doc),
 last_day TEXT NOT NULL,
 basis_points INTEGER NOT NULL CHECK(basis_points BETWEEN 1 AND 9999),
 PRIMARY KEY(terms,last_day)
) STRICT;
PRAGMA user_version=9;
