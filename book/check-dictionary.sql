-- Open the shipped file read-only in the repository root.
WITH corpus AS (
    FROM read_json('book/terms.json', sample_size = -1)
), expected_terms AS (
    SELECT item.* FROM (SELECT unnest(terms) AS item FROM corpus)
), expected_sources AS (
    SELECT item.* FROM (SELECT unnest(sources) AS item FROM corpus)
), expected_cases AS (
    SELECT item.* FROM (SELECT unnest(cases) AS item FROM corpus)
), differences AS (
    (FROM expected_terms EXCEPT ALL FROM terms)
    UNION ALL
    (FROM terms EXCEPT ALL FROM expected_terms)
), case_differences AS (
    (FROM expected_cases EXCEPT ALL FROM diagnostic_cases)
    UNION ALL
    (FROM diagnostic_cases EXCEPT ALL FROM expected_cases)
), source_differences AS (
    (FROM expected_sources EXCEPT ALL FROM sources)
    UNION ALL
    (FROM sources EXCEPT ALL FROM expected_sources)
)
SELECT CASE
    WHEN EXISTS (FROM differences) OR EXISTS (FROM source_differences) OR EXISTS (FROM case_differences)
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
    WHEN (SELECT count(*) FROM case_terms) <> (SELECT sum(len(term_keys)) FROM diagnostic_cases)
        OR (SELECT count(*) FROM case_sources) <> (SELECT sum(len(sources)) FROM diagnostic_cases)
        THEN error('A diagnostic link is missing')
    WHEN (SELECT key FROM lookup_case('督促') LIMIT 1) IS DISTINCT FROM 'paid-invoice-dunned'
        OR (SELECT key FROM lookup_case('FIXED ASSET') LIMIT 1) IS DISTINCT FROM 'asset-depreciation'
        OR NOT EXISTS (SELECT 1 FROM lookup_case('消込日') WHERE field_guide_anchor = 'case-paid-invoice-dunned')
        OR NOT EXISTS (SELECT 1 FROM case_terms WHERE term_key = 'business-role' AND case_key = 'missing-app')
        OR EXISTS (FROM lookup_case('   '))
        THEN error('A symptom, related term, or guide lookup failed')
    ELSE 'Verified the published dictionary and lookup results'
END AS verification;
