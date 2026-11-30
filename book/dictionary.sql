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
    example_ja VARCHAR NOT NULL,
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
WHERE rank < 3 OR contains(lower(concat_ws(' ', definition, definition_ja, example_ja)), q)
ORDER BY rank, lower(english);

DROP TABLE dictionary_input;
COMMIT;
