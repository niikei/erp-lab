INSERT INTO accounts VALUES ('1150','Supplier down payments','asset');
CREATE TABLE advance_requests (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  supplier TEXT NOT NULL, reference TEXT NOT NULL, due TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount>0), UNIQUE(supplier,reference)
) STRICT;
CREATE TABLE supplier_advances (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  supplier TEXT NOT NULL, reference TEXT NOT NULL,
  request TEXT REFERENCES advance_requests(doc),
  amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE UNIQUE INDEX direct_advance_reference ON supplier_advances(supplier,reference) WHERE request IS NULL;
CREATE INDEX advances_by_request ON supplier_advances(request);
CREATE TABLE advance_applications (
  doc TEXT PRIMARY KEY REFERENCES items(doc),
  advance TEXT NOT NULL REFERENCES supplier_advances(doc),
  invoice TEXT NOT NULL REFERENCES items(doc),
  amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE INDEX applications_by_advance ON advance_applications(advance);
CREATE INDEX applications_by_invoice ON advance_applications(invoice);
CREATE TABLE advance_refunds (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  advance TEXT NOT NULL REFERENCES supplier_advances(doc),
  amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE INDEX refunds_by_advance ON advance_refunds(advance);
CREATE VIEW invoice_offsets AS
SELECT doc,invoice FROM credit_notes UNION ALL SELECT doc,invoice FROM advance_applications;
PRAGMA user_version=19;
