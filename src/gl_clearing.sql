-- Each PO in this teaching company has one item. A maintenance document may
-- cover several receipts on that item but contributes only one G/L line.
CREATE VIEW grir_line_assignment AS
 SELECT DISTINCT a.doc, r.po FROM grir_activity a JOIN receipts r ON r.doc=a.receipt;

CREATE TABLE gl_clearings (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 po TEXT NOT NULL REFERENCES purchases(doc)
) STRICT;
CREATE TABLE gl_cleared_lines (
 clearing TEXT NOT NULL REFERENCES gl_clearings(doc),
 item TEXT NOT NULL,
 ordinal INTEGER NOT NULL,
 PRIMARY KEY(clearing,item,ordinal),
 FOREIGN KEY(item,ordinal) REFERENCES lines(doc,ordinal)
) STRICT;
CREATE INDEX gl_cleared_by_item ON gl_cleared_lines(item,ordinal);
CREATE TABLE gl_clearing_resets (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 clearing TEXT NOT NULL UNIQUE REFERENCES gl_clearings(doc),
 reason TEXT NOT NULL
) STRICT;
PRAGMA user_version=26;
