-- The driver validates the source and crosswalk, then writes these three files
-- in a private working directory. Every amount is signed debit minus credit.
CREATE TEMP TABLE legacy AS FROM read_json('legacy.json',columns={
    company:'VARCHAR',ledger:'VARCHAR',currency:'VARCHAR',key_date:'DATE',
    balances:'STRUCT(account VARCHAR,debit BIGINT,credit BIGINT)[]',
    items:'STRUCT(document VARCHAR,account VARCHAR,party VARCHAR,debit BIGINT,credit BIGINT,document_date DATE,reference VARCHAR,due DATE)[]'
});
CREATE TEMP TABLE target AS FROM read_json('target.json',columns={
    company:'VARCHAR',ledger:'VARCHAR',currency:'VARCHAR',key_date:'DATE',
    balances:'STRUCT(account VARCHAR,signed_jpy BIGINT)[]',
    items:'STRUCT(document VARCHAR,account VARCHAR,party VARCHAR,signed_jpy BIGINT,document_date DATE,reference VARCHAR,due DATE)[]'
});
CREATE TEMP TABLE crosswalk AS FROM read_json('mapping.json',columns={
    accounts:'STRUCT(legacy VARCHAR,target VARCHAR)[]',
    parties:'STRUCT(legacy VARCHAR,target VARCHAR)[]',
    documents:'STRUCT(legacy VARCHAR,target VARCHAR)[]'
});
CREATE TEMP VIEW account_map AS SELECT x.* FROM (SELECT unnest(accounts) AS x FROM crosswalk);
CREATE TEMP VIEW party_map AS SELECT x.* FROM (SELECT unnest(parties) AS x FROM crosswalk);
CREATE TEMP VIEW doc_map AS SELECT x.* FROM (SELECT unnest(documents) AS x FROM crosswalk);
CREATE TEMP VIEW target_gl AS SELECT b.* FROM (SELECT unnest(balances) AS b FROM target);
CREATE TEMP VIEW target_items AS SELECT i.* FROM (SELECT unnest(items) AS i FROM target);
CREATE TEMP VIEW source_gl AS
SELECT m.target AS account,sum(b.debit-b.credit) AS signed_jpy
FROM legacy,unnest(balances) AS t(b),account_map m WHERE m.legacy=b.account GROUP BY m.target;
CREATE TEMP VIEW source_items AS
SELECT d.target AS document, a.target AS account, p.target AS party,
       i.debit-i.credit AS signed_jpy, i.document_date,i.reference,i.due
FROM legacy,unnest(items) AS t(i),doc_map d,account_map a,party_map p
WHERE i.document=d.legacy AND i.account=a.legacy AND i.party=p.legacy;

-- Report at three grains. Missing rows are kept on either side of each join.
CREATE TEMP VIEW gl_comparison AS
SELECT coalesce(s.account,t.account) AS record_key,coalesce(s.signed_jpy,0) AS expected,t.signed_jpy AS actual
FROM source_gl s FULL OUTER JOIN target_gl t USING(account);

CREATE TEMP VIEW party_comparison AS
WITH s AS (SELECT account,party,count(*) AS n,sum(signed_jpy) AS amount FROM source_items GROUP BY account,party),
     t AS (SELECT account,party,count(*) AS n,sum(signed_jpy) AS amount FROM target_items GROUP BY account,party)
SELECT coalesce(s.account,t.account)||'/'||coalesce(s.party,t.party) AS record_key,
       s.n AS expected_count,t.n AS actual_count,s.amount AS expected_amount,t.amount AS actual_amount
FROM s FULL OUTER JOIN t USING(account,party);

CREATE TEMP VIEW item_comparison AS
SELECT coalesce(s.document,t.document) AS record_key,s.document IS NOT NULL AS in_source,
       t.document IS NOT NULL AS in_target,s AS expected,t AS actual
FROM source_items s FULL OUTER JOIN target_items t USING(document);

-- The source trial balance and its own reconciliation accounts must already tie.
CREATE TEMP VIEW source_controls AS
SELECT 'trial balance' AS record_key,0::HUGEINT AS expected,coalesce(sum(signed_jpy),0) AS actual FROM source_gl
UNION ALL
SELECT account,coalesce((SELECT signed_jpy FROM source_gl s WHERE s.account=c.account),0),
       coalesce((SELECT sum(signed_jpy) FROM source_items i WHERE i.account=c.account),0)
FROM (VALUES ('1100'),('2000')) AS c(account);

CREATE TEMP VIEW checks AS
SELECT 'source' AS scope,record_key,'signed_jpy' AS field,expected::VARCHAR AS expected,actual::VARCHAR AS actual FROM source_controls
UNION ALL SELECT 'gl',record_key,'signed_jpy',expected::VARCHAR,actual::VARCHAR FROM gl_comparison
UNION ALL SELECT 'partner',record_key,'items',expected_count::VARCHAR,actual_count::VARCHAR FROM party_comparison
UNION ALL SELECT 'partner',record_key,'signed_jpy',expected_amount::VARCHAR,actual_amount::VARCHAR FROM party_comparison
UNION ALL SELECT 'item',record_key,'present',in_source::VARCHAR,in_target::VARCHAR FROM item_comparison
UNION ALL
SELECT 'item',record_key,field,e,a
FROM item_comparison, LATERAL (VALUES
    ('account',expected.account,actual.account),('party',expected.party,actual.party),
    ('signed_jpy',expected.signed_jpy::VARCHAR,actual.signed_jpy::VARCHAR),
    ('document_date',expected.document_date::VARCHAR,actual.document_date::VARCHAR),
    ('reference',expected.reference,actual.reference),('due',expected.due::VARCHAR,actual.due::VARCHAR)
) AS fields(field,e,a) WHERE in_source AND in_target;

SELECT scope,record_key,field,expected,actual FROM checks ORDER BY scope,record_key,field;
