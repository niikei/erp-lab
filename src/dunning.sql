-- Policy L001-D1. Proposals and locally recorded notices carry no journal lines.
CREATE TABLE dunning_controls (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 origin TEXT NOT NULL REFERENCES items(doc),
 blocked INTEGER NOT NULL CHECK(blocked IN (0,1)),
 reason TEXT NOT NULL
) STRICT;
CREATE INDEX dunning_controls_by_origin ON dunning_controls(origin);
CREATE TABLE dunning_proposals (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 party TEXT NOT NULL
) STRICT;
CREATE TABLE dunning_rows (
 proposal TEXT NOT NULL REFERENCES dunning_proposals(doc),
 party TEXT NOT NULL, item TEXT NOT NULL REFERENCES items(doc), origin TEXT NOT NULL REFERENCES items(doc),
 due TEXT NOT NULL, outstanding_JPY INTEGER NOT NULL, credit_JPY INTEGER NOT NULL,
 days_overdue INTEGER NOT NULL, level INTEGER NOT NULL CHECK(level BETWEEN 0 AND 3),
 previous_notice TEXT REFERENCES documents(id), block_doc TEXT REFERENCES documents(id),
 disposition TEXT NOT NULL,
 PRIMARY KEY(proposal,item)
) STRICT;
CREATE INDEX dunning_rows_by_origin ON dunning_rows(origin);
CREATE TABLE dunning_notices (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 proposal TEXT NOT NULL UNIQUE REFERENCES dunning_proposals(doc)
) STRICT;
PRAGMA user_version=14;
