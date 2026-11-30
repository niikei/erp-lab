INSERT INTO accounts VALUES
 ('1300','Equipment at cost','asset'),
 ('1310','Accumulated depreciation','asset'),
 ('5500','Depreciation expense','expense'),
 ('5510','Loss on disposal (gain if negative)','expense');
CREATE TABLE asset_masters (
 doc TEXT PRIMARY KEY REFERENCES items(doc),
 tag TEXT UNIQUE NOT NULL,
 cost INTEGER NOT NULL CHECK(cost>0),
 residual INTEGER NOT NULL CHECK(residual>=0 AND residual<cost),
 useful_months INTEGER NOT NULL CHECK(useful_months BETWEEN 1 AND 600),
 start_month TEXT NOT NULL
) STRICT;
CREATE TABLE depreciation (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 asset TEXT NOT NULL REFERENCES asset_masters(doc),
 amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE INDEX depreciation_by_asset ON depreciation(asset);
CREATE TABLE disposals (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 asset TEXT UNIQUE NOT NULL REFERENCES asset_masters(doc),
 proceeds INTEGER NOT NULL CHECK(proceeds>=0)
) STRICT;
DROP VIEW maturities;
CREATE VIEW maturities AS
 WITH RECURSIVE inherited(doc,origin,due) AS (
   SELECT i.doc,i.doc,coalesce(t.due,date(d.day,'+30 days'))
   FROM items i JOIN documents d ON d.id=i.doc
   LEFT JOIN due_dates t ON t.doc=i.doc WHERE d.kind IN ('invoice','bill','ar-invoice','ap-invoice','fx-invoice','acquire')
   UNION ALL
   SELECT c.clearing,i.origin,i.due FROM inherited i
   JOIN cleared_items c ON c.item=i.doc JOIN documents d ON d.id=c.clearing
   WHERE d.kind='residual'
 )
 SELECT doc,origin,due FROM inherited;
PRAGMA user_version=7;
