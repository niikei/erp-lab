-- Header reference from an independently issued invoice or journal voucher.
CREATE TABLE vouchers (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 series TEXT NOT NULL, party TEXT NOT NULL, reference TEXT NOT NULL, doc_date TEXT NOT NULL,
 UNIQUE(series,party,reference)
) STRICT;
CREATE TABLE payment_controls (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 item TEXT NOT NULL REFERENCES items(doc),
 blocked INTEGER NOT NULL CHECK(blocked IN (0,1)),
 reason TEXT NOT NULL
) STRICT;
CREATE INDEX controls_by_item ON payment_controls(item);
DROP VIEW maturities;
CREATE VIEW maturities AS
 WITH RECURSIVE inherited(doc,origin,due) AS (
   SELECT i.doc,i.doc,coalesce(t.due,date(d.day,'+30 days'))
   FROM items i JOIN documents d ON d.id=i.doc
   LEFT JOIN due_dates t ON t.doc=i.doc WHERE d.kind IN ('invoice','bill','ar-invoice','ap-invoice')
   UNION ALL
   SELECT c.clearing,i.origin,i.due FROM inherited i
   JOIN cleared_items c ON c.item=i.doc JOIN documents d ON d.id=c.clearing
   WHERE d.kind='residual'
 )
 SELECT doc,origin,due FROM inherited;
CREATE TABLE bank_lines (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 bank_ref TEXT NOT NULL UNIQUE,
 amount INTEGER NOT NULL CHECK(amount<>0)
) STRICT;
CREATE TABLE bank_matches (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 statement TEXT NOT NULL REFERENCES bank_lines(doc)
) STRICT;
CREATE TABLE bank_match_entries (
 match_id TEXT NOT NULL REFERENCES bank_matches(doc),
 book_doc TEXT NOT NULL REFERENCES documents(id),
 PRIMARY KEY(match_id,book_doc)
) STRICT;
CREATE INDEX matches_by_entry ON bank_match_entries(book_doc);
CREATE TABLE bank_resets (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 match_id TEXT NOT NULL UNIQUE REFERENCES bank_matches(doc)
) STRICT;
PRAGMA user_version=4;
