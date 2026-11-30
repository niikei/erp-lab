INSERT INTO accounts VALUES ('5300','Production variance','expense');
CREATE TABLE labor_charges (
 doc TEXT PRIMARY KEY REFERENCES operations(doc),
 actual INTEGER NOT NULL CHECK(actual>0)
) STRICT;
-- All pre-v5 orders used this BOM and a fixed assembly rate of 2,000 JPY.
INSERT INTO labor_charges SELECT doc,2000*quantity FROM operations WHERE step='labor';
CREATE TABLE order_settlements (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 job TEXT NOT NULL UNIQUE REFERENCES orders(doc),
 variance INTEGER NOT NULL
) STRICT;
CREATE INDEX operations_by_order ON operations(job,step);
PRAGMA user_version=5;
