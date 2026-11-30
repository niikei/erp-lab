-- Open the shipped file read-only in the repository root.
WITH corpus AS (
    FROM read_json('book/terms.json', sample_size = -1)
), expected_terms AS (
    SELECT item.* FROM (SELECT unnest(terms) AS item FROM corpus)
), expected_sources AS (
    SELECT item.* FROM (SELECT unnest(sources) AS item FROM corpus)
), differences AS (
    (FROM expected_terms EXCEPT ALL FROM terms)
    UNION ALL
    (FROM terms EXCEPT ALL FROM expected_terms)
), source_differences AS (
    (FROM expected_sources EXCEPT ALL FROM sources)
    UNION ALL
    (FROM sources EXCEPT ALL FROM expected_sources)
)
SELECT CASE
    WHEN EXISTS (FROM differences) OR EXISTS (FROM source_differences)
        THEN error('The published DuckDB dictionary differs from book/terms.json')
    WHEN (SELECT key FROM lookup('売掛金') LIMIT 1) IS DISTINCT FROM 'accounts-receivable'
        OR (SELECT key FROM lookup('WIP') LIMIT 1) IS DISTINCT FROM 'work-in-process'
        OR (SELECT key FROM lookup('Residual Item') LIMIT 1) IS DISTINCT FROM 'residual-item'
        THEN error('An English, Japanese or abbreviation lookup failed')
    WHEN NOT EXISTS (SELECT 1 FROM lookup('PP') WHERE key = 'production-order')
        OR NOT EXISTS (SELECT 1 FROM lookup('同じ得意先の別請求') WHERE key = 'reset-clearing')
        THEN error('A domain or example lookup failed')
    WHEN (SELECT count(*) FROM term_sources) <> (SELECT sum(len(sources)) FROM terms)
        THEN error('A citation is missing')
    ELSE 'Verified the published dictionary and lookup results'
END AS verification;
