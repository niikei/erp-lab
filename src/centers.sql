CREATE TABLE cost_centers (
 code TEXT PRIMARY KEY,
 name TEXT NOT NULL
) STRICT;
INSERT INTO cost_centers VALUES ('UTIL','Plant services'),('ASSY','Assembly'),
 ('FINISH','Finishing'),('PACK','Packing');

-- An assignment is an attribute of an actual journal line. Older lines genuinely
-- have no recorded center; a report must keep them in the reconciliation.
CREATE TABLE center_assignments (
 doc TEXT NOT NULL, ordinal INTEGER NOT NULL, center TEXT NOT NULL REFERENCES cost_centers(code),
 PRIMARY KEY(doc,ordinal), FOREIGN KEY(doc,ordinal) REFERENCES lines(doc,ordinal)
) STRICT;
CREATE TABLE center_distributions (
 doc TEXT PRIMARY KEY REFERENCES documents(id), source_doc TEXT NOT NULL, source_line INTEGER NOT NULL,
 FOREIGN KEY(source_doc,source_line) REFERENCES center_assignments(doc,ordinal)
) STRICT;
CREATE INDEX distributions_by_source ON center_distributions(source_doc,source_line);
CREATE TABLE distribution_receivers (
 distribution TEXT NOT NULL REFERENCES center_distributions(doc),
 center TEXT NOT NULL REFERENCES cost_centers(code),
 weight INTEGER NOT NULL CHECK(weight>0), amount INTEGER NOT NULL CHECK(amount>=0),
 PRIMARY KEY(distribution,center)
) STRICT;
PRAGMA user_version=17;
