INSERT INTO accounts VALUES ('1400','Deductible input tax','asset'),('2200','Output tax','liability');
CREATE TABLE tax_codes (
 code TEXT PRIMARY KEY,
 side TEXT NOT NULL CHECK(side IN ('input','output')),
 rate_bps INTEGER NOT NULL CHECK(rate_bps BETWEEN 0 AND 10000),
 account TEXT NOT NULL REFERENCES accounts(code)
) STRICT;
INSERT INTO tax_codes VALUES ('I75','input',750,'1400'),('O75','output',750,'2200'),
 ('I0','input',0,'1400'),('O0','output',0,'2200');
-- Amounts are positive on invoices and negative on reductions, on either side.
CREATE TABLE tax_items (
 doc TEXT PRIMARY KEY REFERENCES documents(id),
 invoice TEXT NOT NULL REFERENCES documents(id),
 code TEXT NOT NULL REFERENCES tax_codes(code),
 basis TEXT NOT NULL CHECK(basis IN ('NET','GROSS','REDUCTION')),
 net INTEGER NOT NULL, tax INTEGER NOT NULL,
 CHECK ((basis='REDUCTION' AND net<=0 AND tax<=0 AND net+tax<0 AND invoice<>doc)
   OR (basis<>'REDUCTION' AND net>=0 AND tax>=0 AND net+tax>0 AND invoice=doc))
) STRICT;
CREATE INDEX tax_items_origin ON tax_items(invoice);
PRAGMA user_version=10;
