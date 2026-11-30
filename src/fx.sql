INSERT INTO accounts VALUES
 ('1110','Receivables valuation adjustment','asset'),
 ('5400','Unrealized exchange difference','expense'),
 ('5410','Realized exchange difference','expense');
UPDATE vouchers SET series='AR' WHERE series='ar-invoice';
UPDATE vouchers SET series='AP' WHERE series='ap-invoice';
CREATE TABLE fx_invoices (
 doc TEXT PRIMARY KEY REFERENCES items(doc), usd_cents INTEGER NOT NULL CHECK(usd_cents>0),
 initial_rate INTEGER NOT NULL CHECK(initial_rate>0)
) STRICT;
CREATE TABLE valuations (
 doc TEXT PRIMARY KEY REFERENCES documents(id), invoice TEXT NOT NULL REFERENCES fx_invoices(doc),
 rate INTEGER NOT NULL CHECK(rate>0), delta INTEGER NOT NULL
) STRICT;
CREATE INDEX valuations_by_invoice ON valuations(invoice);
CREATE TABLE fx_receipts (
 doc TEXT PRIMARY KEY REFERENCES documents(id), invoice TEXT NOT NULL UNIQUE REFERENCES fx_invoices(doc),
 rate INTEGER NOT NULL CHECK(rate>0)
) STRICT;
DROP VIEW maturities;
CREATE VIEW maturities AS
 WITH RECURSIVE inherited(doc,origin,due) AS (
   SELECT i.doc,i.doc,coalesce(t.due,date(d.day,'+30 days'))
   FROM items i JOIN documents d ON d.id=i.doc
   LEFT JOIN due_dates t ON t.doc=i.doc WHERE d.kind IN ('invoice','bill','ar-invoice','ap-invoice','fx-invoice')
   UNION ALL
   SELECT c.clearing,i.origin,i.due FROM inherited i
   JOIN cleared_items c ON c.item=i.doc JOIN documents d ON d.id=c.clearing
   WHERE d.kind='residual'
 )
 SELECT doc,origin,due FROM inherited;
PRAGMA user_version=6;
