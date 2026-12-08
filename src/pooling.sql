-- Each legal entity keeps its own ledger for intercompany loans.
INSERT INTO accounts VALUES ('1160','Intercompany pool loans receivable','asset'),
                            ('2160','Intercompany pool loans payable','liability');
-- A booked transfer reference identifies one movement on this ledger's one bank account.
CREATE UNIQUE INDEX pool_bank_reference ON vouchers(reference) WHERE series='cash-pool';
PRAGMA user_version=20;
