-- An explicit invoice due date overrides the case's usual net 30 days.
CREATE TABLE due_dates (
 doc TEXT PRIMARY KEY REFERENCES items(doc),
 due TEXT NOT NULL
) STRICT;
CREATE VIEW maturities AS
 WITH RECURSIVE inherited(doc,origin,due) AS (
   SELECT i.doc,i.doc,coalesce(t.due,date(d.day,'+30 days'))
   FROM items i JOIN documents d ON d.id=i.doc
   LEFT JOIN due_dates t ON t.doc=i.doc WHERE d.kind IN ('invoice','bill')
   UNION ALL
   SELECT c.clearing,i.origin,i.due FROM inherited i
   JOIN cleared_items c ON c.item=i.doc JOIN documents d ON d.id=c.clearing
   WHERE d.kind='residual'
 )
 SELECT doc,origin,due FROM inherited;
PRAGMA user_version=2;
