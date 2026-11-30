CREATE TABLE wip_adjustments (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 job TEXT NOT NULL REFERENCES orders(doc),
 variance INTEGER NOT NULL CHECK(variance<>0)
) STRICT;
CREATE INDEX wip_by_order ON wip_adjustments(job);
PRAGMA user_version=8;
