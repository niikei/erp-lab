-- Run in the repository root, using the dictionary file as the CLI database.
-- All data come from the same JSON document used by Typst.
BEGIN TRANSACTION;

CREATE TEMP TABLE dictionary_input AS
FROM read_json('book/terms.json', sample_size = -1);

CREATE OR REPLACE TABLE sources (
    id VARCHAR PRIMARY KEY,
    publisher VARCHAR NOT NULL,
    title VARCHAR NOT NULL,
    url VARCHAR NOT NULL CHECK (starts_with(url, 'https://'))
);

INSERT INTO sources
SELECT item.* FROM (SELECT unnest(sources) AS item FROM dictionary_input)
ORDER BY item.id;

CREATE OR REPLACE TABLE terms (
    key VARCHAR PRIMARY KEY,
    english VARCHAR UNIQUE NOT NULL,
    japanese VARCHAR NOT NULL,
    reading VARCHAR NOT NULL,
    domain VARCHAR NOT NULL,
    areas VARCHAR[] NOT NULL CHECK (len(areas) > 0),
    aliases VARCHAR[] NOT NULL,
    definition VARCHAR NOT NULL,
    definition_ja VARCHAR NOT NULL,
    example_en VARCHAR NOT NULL CHECK (length(trim(example_en)) > 0),
    example_ja VARCHAR NOT NULL CHECK (length(trim(example_ja)) > 0),
    sources VARCHAR[] NOT NULL CHECK (len(sources) > 0)
);

INSERT INTO terms BY NAME
SELECT item.* FROM (SELECT unnest(terms) AS item FROM dictionary_input)
ORDER BY item.key;

CREATE OR REPLACE VIEW term_sources AS
SELECT terms.key AS term_key, sources.*
FROM (SELECT key, unnest(sources) AS source_id FROM terms) AS terms
JOIN sources ON sources.id = terms.source_id;

SELECT CASE WHEN (
    SELECT count(*) FROM term_sources
) <> (
    SELECT sum(len(sources)) FROM terms
) THEN error('A term references an unknown source')
WHEN NOT EXISTS (FROM terms) THEN error('Empty vocabulary')
ELSE 'Verified vocabulary sources' END AS verification;

-- Exact English, Japanese and alias matches precede substring and text matches.
CREATE OR REPLACE MACRO lookup(query_text) AS TABLE
WITH needle AS (
    SELECT lower(trim(query_text)) AS q
), matches AS (
    SELECT t.*, CASE
        WHEN q IN (lower(t.key), lower(t.english), lower(t.japanese), t.reading)
            OR list_contains(list_transform(t.aliases, lambda a: lower(a)), q) THEN 0
        WHEN list_contains(list_transform(t.areas, lambda a: lower(a)), q) OR q = lower(t.domain) THEN 1
        WHEN contains(lower(concat_ws(' ', t.english, t.key, t.japanese, t.reading,
                 array_to_string(t.aliases, ' '))), q) THEN 2
        ELSE 3
    END AS rank, q
    FROM terms AS t CROSS JOIN needle WHERE q <> ''
)
SELECT * EXCLUDE (q, rank) FROM matches
WHERE rank < 3 OR contains(lower(concat_ws(' ', definition, definition_ja, example_en, example_ja)), q)
ORDER BY rank, lower(english);

CREATE OR REPLACE TABLE diagnostic_cases (
    key VARCHAR PRIMARY KEY,
    english VARCHAR NOT NULL,
    symptom_ja VARCHAR NOT NULL,
    keywords VARCHAR[] NOT NULL,
    evidence_ja VARCHAR[] NOT NULL CHECK (len(evidence_ja) > 0),
    decision_ja VARCHAR NOT NULL,
    term_keys VARCHAR[] NOT NULL CHECK (len(term_keys) > 0 AND len(term_keys) = len(list_distinct(term_keys))),
    sources VARCHAR[] NOT NULL CHECK (len(sources) > 0)
);

INSERT INTO diagnostic_cases BY NAME
SELECT item.* FROM (SELECT unnest(cases) AS item FROM dictionary_input)
ORDER BY item.key;

CREATE OR REPLACE VIEW case_terms AS
SELECT refs.case_key, terms.key AS term_key, terms.english, terms.japanese
FROM (SELECT key AS case_key, unnest(term_keys) AS term_key FROM diagnostic_cases) AS refs
JOIN terms ON terms.key = refs.term_key;

CREATE OR REPLACE VIEW case_sources AS
SELECT refs.case_key, sources.*
FROM (SELECT key AS case_key, unnest(sources) AS source_id FROM diagnostic_cases) AS refs
JOIN sources ON sources.id = refs.source_id;

SELECT CASE
    WHEN NOT EXISTS (FROM diagnostic_cases) THEN error('Empty case index')
    WHEN (SELECT count(*) FROM case_terms) <> (SELECT sum(len(term_keys)) FROM diagnostic_cases)
        THEN error('A case references an unknown term')
    WHEN (SELECT count(*) FROM case_sources) <> (SELECT sum(len(sources)) FROM diagnostic_cases)
        THEN error('A case references an unknown source')
    ELSE 'Verified case references'
END AS verification;

-- Prefer an explicit symptom to a term mentioned in multiple diagnoses.
CREATE OR REPLACE MACRO lookup_case(query_text) AS TABLE
WITH needle AS (
    SELECT lower(trim(query_text)) AS q
), matches AS (
    SELECT c.*, CASE
        WHEN q IN (lower(c.key), lower(c.english), c.symptom_ja)
            OR list_contains(list_transform(c.keywords, lambda k: lower(k)), q) THEN 0
        WHEN contains(lower(concat_ws(' ', c.key, c.english, c.symptom_ja,
                  array_to_string(c.keywords, ' '))), q) THEN 1
        WHEN EXISTS (
            SELECT 1 FROM terms AS t WHERE list_contains(c.term_keys, t.key)
            AND (q IN (lower(t.key), lower(t.english), t.japanese, t.reading)
                 OR list_contains(list_transform(t.aliases, lambda a: lower(a)), q))
        ) THEN 2
        ELSE 3
    END AS rank, q
    FROM diagnostic_cases AS c CROSS JOIN needle WHERE q <> ''
)
SELECT * EXCLUDE (q, rank), 'case-' || key AS field_guide_anchor
FROM matches
WHERE rank < 3 OR contains(lower(concat_ws(' ', array_to_string(evidence_ja, ' '), decision_ja)), q)
ORDER BY rank, key;

CREATE OR REPLACE TABLE apps (
    key VARCHAR PRIMARY KEY,
    english VARCHAR NOT NULL,
    japanese VARCHAR NOT NULL,
    area VARCHAR NOT NULL,
    evidence_ja VARCHAR NOT NULL,
    lab_ja VARCHAR NOT NULL,
    term_keys VARCHAR[] NOT NULL CHECK (len(term_keys) > 0),
    case_keys VARCHAR[] NOT NULL,
    sources VARCHAR[] NOT NULL CHECK (len(sources) > 0)
);
INSERT INTO apps BY NAME
SELECT item.* FROM (SELECT unnest(apps) AS item FROM dictionary_input)
ORDER BY item.key;

CREATE OR REPLACE MACRO lookup_app(query_text) AS TABLE
WITH needle AS (
    SELECT lower(trim(query_text)) AS q
), matches AS (
    SELECT a.*, q, CASE
        WHEN q IN (a.key, lower(a.english), a.japanese) THEN 0
        WHEN contains(lower(concat_ws(' ', a.key, a.english, a.japanese, a.area)), q) THEN 1
        WHEN EXISTS (
            FROM terms t WHERE list_contains(a.term_keys, t.key)
            AND q IN (t.key, lower(t.english), t.japanese, t.reading)
        ) THEN 2
        ELSE 3
    END AS rank
    FROM apps a CROSS JOIN needle WHERE q <> ''
)
SELECT * EXCLUDE (rank, q) FROM matches
WHERE rank < 3 OR contains(lower(concat_ws(' ', evidence_ja, lab_ja)), q)
ORDER BY rank, key;

CREATE OR REPLACE TABLE dialogues (
    key VARCHAR PRIMARY KEY,
    english VARCHAR NOT NULL,
    japanese VARCHAR NOT NULL,
    keywords VARCHAR[] NOT NULL,
    turns STRUCT(role_en VARCHAR, role_ja VARCHAR, en VARCHAR, ja VARCHAR)[] NOT NULL CHECK (len(turns) >= 2),
    system_messages STRUCT(code VARCHAR, en VARCHAR, ja VARCHAR, source VARCHAR)[] NOT NULL,
    term_keys VARCHAR[] NOT NULL CHECK (len(term_keys) > 0),
    case_keys VARCHAR[] NOT NULL,
    app_keys VARCHAR[] NOT NULL,
    sources VARCHAR[] NOT NULL CHECK (len(sources) > 0)
);
INSERT INTO dialogues BY NAME
SELECT item.* FROM (SELECT unnest(dialogues) AS item FROM dictionary_input)
ORDER BY item.key;

CREATE OR REPLACE VIEW dialogue_turns AS
SELECT key AS dialogue_key, step AS turn_number, turn.role_en, turn.role_ja, turn.en, turn.ja
FROM dialogues, UNNEST(turns) WITH ORDINALITY AS t(turn, step);

CREATE OR REPLACE VIEW sap_messages AS
SELECT key AS dialogue_key, m.code, m.en, m.ja, m.source, s.url
FROM dialogues d, UNNEST(d.system_messages) AS t(m), sources s
WHERE s.id = m.source;

CREATE OR REPLACE MACRO lookup_dialogue(query_text) AS TABLE
WITH needle AS (
    SELECT lower(trim(query_text)) AS q
), matches AS (
    SELECT d.*, q, CASE
        WHEN q IN (lower(d.english), d.key, d.japanese)
            OR list_contains(list_transform(d.keywords, lambda word: lower(word)), q)
            OR EXISTS (FROM sap_messages m WHERE m.dialogue_key=d.key
                AND replace(lower(m.code),' ','')=replace(q,' ','')) THEN 0
        WHEN contains(lower(concat_ws(' ', d.english, d.japanese, array_to_string(d.keywords, ' '))), q) THEN 1
        WHEN EXISTS (FROM dialogue_turns t WHERE t.dialogue_key=d.key
                AND contains(lower(concat_ws(' ', t.en, t.ja, t.role_en, t.role_ja)), q))
            OR EXISTS (FROM sap_messages m WHERE m.dialogue_key=d.key
                AND contains(lower(concat_ws(' ', m.code, m.en, m.ja)),q)) THEN 2
        WHEN EXISTS (FROM terms t WHERE list_contains(d.term_keys,t.key)
                AND q IN (t.key, lower(t.english), t.japanese, t.reading)) THEN 3
        ELSE 4
    END AS rank
    FROM dialogues d CROSS JOIN needle WHERE q <> ''
)
SELECT * EXCLUDE (rank, q), 'dialogue-' || key AS anchor FROM matches
WHERE rank < 4 ORDER BY rank, key;

-- Each row links one dictionary article to an actual guided exercise.
CREATE OR REPLACE TABLE practice_stations (
    station VARCHAR PRIMARY KEY,
    title VARCHAR NOT NULL,
    articles VARCHAR[] NOT NULL CHECK (len(articles) > 0 AND len(articles) = len(list_distinct(articles)))
);
INSERT INTO practice_stations BY NAME
SELECT item.* FROM (SELECT unnest(practice) AS item FROM dictionary_input);
CREATE OR REPLACE VIEW article_practice AS
SELECT unnest(articles) AS anchor, station, title FROM practice_stations;
DROP TABLE dictionary_input;
COMMIT;
