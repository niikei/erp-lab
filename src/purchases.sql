-- Every previously stored order used its material's standard price.
CREATE TABLE purchase_terms (
 po TEXT PRIMARY KEY REFERENCES purchases(doc), unit_price INTEGER NOT NULL CHECK(unit_price>0),
 tolerance_bps INTEGER CHECK(tolerance_bps BETWEEN 0 AND 10000)
) STRICT;
INSERT INTO purchase_terms SELECT o.doc,m.unit_cost,NULL FROM purchases o JOIN materials m ON o.sku=m.sku;

CREATE TABLE bill_quantities (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 receipt TEXT NOT NULL REFERENCES receipts(doc),
 quantity INTEGER NOT NULL CHECK(quantity>0),
 net_amount INTEGER NOT NULL CHECK(net_amount>0)
) STRICT;
INSERT INTO bill_quantities SELECT b.doc,b.receipt,r.quantity,-i.amount
 FROM supplier_bills b JOIN receipts r ON b.receipt=r.doc JOIN items i ON i.doc=b.doc;
DROP TABLE supplier_bills;
ALTER TABLE bill_quantities RENAME TO supplier_bills;
CREATE INDEX bills_by_receipt ON supplier_bills(receipt);

DROP VIEW maturities;
CREATE VIEW maturities AS
 WITH RECURSIVE inherited(doc,origin,due) AS (
   SELECT i.doc,i.doc,coalesce(t.due,date(d.day,'+30 days'))
   FROM items i JOIN documents d ON d.id=i.doc
   LEFT JOIN due_dates t ON t.doc=i.doc WHERE d.kind IN ('invoice','bill','bill-part','ar-invoice','ap-invoice','fx-invoice','acquire')
   UNION ALL
   SELECT c.clearing,i.origin,i.due FROM inherited i
   JOIN cleared_items c ON c.item=i.doc JOIN documents d ON d.id=c.clearing
   WHERE d.kind='residual'
 )
 SELECT doc,origin,due FROM inherited;
PRAGMA user_version=11;
