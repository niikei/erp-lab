CREATE TABLE grir_confirmations (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 po TEXT NOT NULL REFERENCES purchases(doc),
 reference TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity>0),
 amount INTEGER NOT NULL CHECK(amount>0),
 UNIQUE(po,reference)
) STRICT;
CREATE TABLE grir_maintenance (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 confirmation TEXT NOT NULL UNIQUE REFERENCES grir_confirmations(doc)
) STRICT;
CREATE TABLE grir_allocations (
 maintenance TEXT NOT NULL REFERENCES grir_maintenance(doc),
 receipt TEXT NOT NULL REFERENCES receipts(doc),
 quantity INTEGER NOT NULL CHECK(quantity>0),
 PRIMARY KEY(maintenance,receipt)
) STRICT;
CREATE INDEX grir_allocations_by_receipt ON grir_allocations(receipt);
CREATE TABLE grir_cancellations (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 maintenance TEXT NOT NULL UNIQUE REFERENCES grir_maintenance(doc),
 reason TEXT NOT NULL
) STRICT;
-- Quantities on a receipt have three distinct meanings. A cancellation changes
-- only the maintained quantity; a later invoice is a separate event.
CREATE VIEW grir_activity(receipt,doc,received,invoiced,maintained) AS
 SELECT doc,doc,quantity,0,0 FROM receipts
 UNION ALL SELECT receipt,doc,0,quantity,0 FROM supplier_bills
 UNION ALL SELECT receipt,maintenance,0,0,quantity FROM grir_allocations
 UNION ALL SELECT a.receipt,c.doc,0,0,-a.quantity
 FROM grir_cancellations c JOIN grir_allocations a ON a.maintenance=c.maintenance;
PRAGMA user_version=25;
