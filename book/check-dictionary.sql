-- Open the shipped file read-only in the repository root.
WITH corpus AS (
    FROM read_json('book/terms.json', sample_size = -1)
), expected_terms AS (
    SELECT item.* FROM (SELECT unnest(terms) AS item FROM corpus)
), expected_sources AS (
    SELECT item.* FROM (SELECT unnest(sources) AS item FROM corpus)
), expected_cases AS (
    SELECT item.* FROM (SELECT unnest(cases) AS item FROM corpus)
), expected_apps AS (
    SELECT item.* FROM (SELECT unnest(apps) AS item FROM corpus)
), expected_dialogues AS (
    SELECT item.* FROM (SELECT unnest(dialogues) AS item FROM corpus)
), dialogue_differences AS (
    (FROM expected_dialogues EXCEPT ALL FROM dialogues)
    UNION ALL
    (FROM dialogues EXCEPT ALL FROM expected_dialogues)
), app_differences AS (
    (FROM expected_apps EXCEPT ALL FROM apps)
    UNION ALL
    (FROM apps EXCEPT ALL FROM expected_apps)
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
    WHEN EXISTS (FROM dialogue_differences) OR EXISTS (FROM differences) OR EXISTS (FROM source_differences) OR EXISTS (FROM case_differences) OR EXISTS (FROM app_differences)
        THEN error('The published DuckDB dictionary differs from book/terms.json')
    WHEN (SELECT key FROM lookup('売掛金') LIMIT 1) IS DISTINCT FROM 'accounts-receivable'
        OR (SELECT key FROM lookup('WIP') LIMIT 1) IS DISTINCT FROM 'work-in-process'
        OR (SELECT key FROM lookup('Residual Item') LIMIT 1) IS DISTINCT FROM 'residual-item'
        THEN error('An English, Japanese or abbreviation lookup failed')
    WHEN NOT EXISTS (SELECT 1 FROM lookup('PP') WHERE key = 'production-order')
        OR NOT EXISTS (SELECT 1 FROM lookup('同じ得意先の別請求') WHERE key = 'reset-clearing')
        OR NOT EXISTS (SELECT 1 FROM lookup('a new debit item for 40') WHERE key = 'residual-item')
        OR EXISTS (FROM terms WHERE trim(example_en)='' OR trim(example_ja)='' OR example_en=example_ja)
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
    WHEN EXISTS (SELECT unnest(term_keys) FROM apps EXCEPT SELECT key FROM terms)
        OR EXISTS (SELECT unnest(case_keys) FROM apps EXCEPT SELECT key FROM diagnostic_cases)
        OR EXISTS (SELECT unnest(sources) FROM apps EXCEPT SELECT id FROM sources)
        THEN error('An application references an unknown entry')
    WHEN (SELECT key FROM lookup_app('F0711') LIMIT 1) IS DISTINCT FROM 'f0711'
        OR (SELECT key FROM lookup_app('Display Automatic Payments Logs') LIMIT 1) IS DISTINCT FROM 'f6782'
        OR NOT EXISTS (FROM lookup_app('督促') WHERE key = 'f2435')
        OR EXISTS (FROM lookup_app(' '))
        THEN error('A Fiori application lookup failed')
    WHEN EXISTS (SELECT unnest(term_keys) FROM dialogues EXCEPT SELECT key FROM terms)
        OR EXISTS (SELECT unnest(case_keys) FROM dialogues EXCEPT SELECT key FROM diagnostic_cases)
        OR EXISTS (SELECT unnest(app_keys) FROM dialogues EXCEPT SELECT key FROM apps)
        OR EXISTS (SELECT unnest(sources) FROM dialogues EXCEPT SELECT id FROM sources)
        OR EXISTS (SELECT key FROM terms EXCEPT SELECT unnest(term_keys) FROM dialogues)
        OR (SELECT count(*) FROM sap_messages) <> (SELECT sum(len(system_messages)) FROM dialogues)
        OR EXISTS (FROM sap_messages m JOIN dialogues d ON d.key=m.dialogue_key WHERE NOT list_contains(d.sources,m.source))
        OR EXISTS (FROM dialogue_turns WHERE least(coalesce(length(trim(en)),0),coalesce(length(trim(ja)),0),
                coalesce(length(trim(role_en)),0),coalesce(length(trim(role_ja)),0))=0 OR en=ja)
        THEN error('A dialogue has a missing link, source, or translation')
    WHEN (SELECT key FROM lookup_dialogue('F5903') LIMIT 1) IS DISTINCT FROM 'period-queue'
        OR (SELECT key FROM lookup_dialogue('M8 147') LIMIT 1) IS DISTINCT FROM 'missing-account'
        OR NOT EXISTS (FROM lookup_dialogue('six wheels') WHERE key='grir-one-wheel')
        OR NOT EXISTS (FROM lookup_dialogue('署名済み変更契約') WHERE key='invoice-tolerance')
        OR EXISTS (FROM lookup_dialogue(' '))
        THEN error('Dialogue search failed')
    WHEN EXISTS (SELECT unnest(practice, recursive := true) FROM corpus EXCEPT ALL FROM practice_stations)
        OR EXISTS (FROM practice_stations EXCEPT ALL SELECT unnest(practice, recursive := true) FROM corpus)
        OR EXISTS (SELECT anchor FROM article_practice EXCEPT (
            SELECT 'glossary-' || key FROM terms UNION ALL SELECT 'case-' || key FROM diagnostic_cases
            UNION ALL SELECT 'dialogue-' || key FROM dialogues UNION ALL SELECT 'app-' || key FROM apps))
        THEN error('A practice station or article link differs from the dictionary')
    ELSE 'Verified the published dictionary and lookup results'
END AS verification;
