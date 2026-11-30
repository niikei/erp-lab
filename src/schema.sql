-- One company, JPY, one warehouse and calendar fiscal year.
CREATE TABLE accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  class TEXT NOT NULL CHECK(class IN ('asset','liability','equity','revenue','expense'))
) STRICT;
INSERT INTO accounts VALUES
 ('1000','Bank','asset'), ('1100','Trade receivables','asset'),
 ('1200','Raw materials','asset'), ('1210','Work in process','asset'),
 ('1220','Finished goods','asset'), ('2000','Trade payables','liability'),
 ('2100','GR/IR clearing','liability'), ('3000','Share capital','equity'),
 ('4000','Sales revenue','revenue'), ('5000','Cost of goods sold','expense'),
 ('5100','Operating expenses','expense'), ('5200','Purchase price variance','expense');
CREATE TABLE documents (
  seq INTEGER PRIMARY KEY,
  id TEXT UNIQUE NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  arguments TEXT NOT NULL
) STRICT;
CREATE INDEX documents_by_day ON documents(day, seq);
CREATE TABLE lines (
  doc TEXT NOT NULL REFERENCES documents(id),
  ordinal INTEGER NOT NULL,
  account TEXT NOT NULL REFERENCES accounts(code),
  amount INTEGER NOT NULL CHECK(amount <> 0),
  PRIMARY KEY(doc, ordinal)
) STRICT;
CREATE INDEX lines_by_account ON lines(account);
CREATE TABLE links (
  doc TEXT NOT NULL REFERENCES documents(id),
  source TEXT NOT NULL REFERENCES documents(id),
  PRIMARY KEY(doc,source)
) STRICT;
CREATE TABLE materials (sku TEXT PRIMARY KEY, unit_cost INTEGER NOT NULL CHECK(unit_cost>0)) STRICT;
INSERT INTO materials VALUES ('KIT',12000),('WHEEL',3000),('BIKE',20000);
CREATE TABLE bom (
  product TEXT NOT NULL REFERENCES materials(sku),
  part TEXT NOT NULL REFERENCES materials(sku),
  quantity INTEGER NOT NULL CHECK(quantity>0),
  PRIMARY KEY(product,part)
) STRICT;
INSERT INTO bom VALUES ('BIKE','KIT',1),('BIKE','WHEEL',2);
CREATE TABLE movements (
  doc TEXT NOT NULL REFERENCES documents(id),
  sku TEXT NOT NULL REFERENCES materials(sku),
  quantity INTEGER NOT NULL CHECK(quantity<>0),
  PRIMARY KEY(doc,sku)
) STRICT;
CREATE TABLE purchases (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  vendor TEXT NOT NULL,
  sku TEXT NOT NULL REFERENCES materials(sku),
  quantity INTEGER NOT NULL CHECK(quantity>0)
) STRICT;
CREATE TABLE receipts (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  po TEXT NOT NULL REFERENCES purchases(doc),
  quantity INTEGER NOT NULL CHECK(quantity>0)
) STRICT;
CREATE TABLE supplier_bills (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  receipt TEXT UNIQUE NOT NULL REFERENCES receipts(doc)
) STRICT;
CREATE TABLE orders (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  quantity INTEGER NOT NULL CHECK(quantity>0)
) STRICT;
CREATE TABLE operations (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  job TEXT NOT NULL REFERENCES orders(doc),
  step TEXT NOT NULL CHECK(step IN ('issue','labor','finish')),
  quantity INTEGER NOT NULL CHECK(quantity>0)
) STRICT;
CREATE TABLE shipments (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  customer TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity>0)
) STRICT;
CREATE TABLE sales_invoices (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  shipment TEXT NOT NULL UNIQUE REFERENCES shipments(doc)
) STRICT;
-- An open item is signed in the same direction as its reconciliation account.
CREATE TABLE items (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  account TEXT NOT NULL CHECK(account IN ('1100','2000')) REFERENCES accounts(code),
  party TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount<>0)
) STRICT;
CREATE TABLE cleared_items (
  clearing TEXT NOT NULL REFERENCES documents(id),
  item TEXT NOT NULL REFERENCES items(doc),
  PRIMARY KEY(clearing,item)
) STRICT;
CREATE INDEX cleared_by_item ON cleared_items(item);
CREATE TABLE resets (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  clearing TEXT NOT NULL UNIQUE REFERENCES documents(id)
) STRICT;
CREATE TABLE reversals (
  doc TEXT PRIMARY KEY REFERENCES documents(id),
  original TEXT NOT NULL UNIQUE REFERENCES documents(id)
) STRICT;
CREATE TABLE periods (
  last_day TEXT PRIMARY KEY,
  closing_doc TEXT UNIQUE NOT NULL REFERENCES documents(id)
) STRICT;
PRAGMA application_id=1163022412;
PRAGMA user_version=1;
