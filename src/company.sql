-- One legal entity per SQLite file. Existing ledgers belong to the original factory.
CREATE TABLE company (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    code TEXT NOT NULL CHECK(length(code)=4 AND code NOT GLOB '*[^A-Z0-9]*')
) STRICT;
INSERT INTO company VALUES (1,'L001');
PRAGMA user_version=21;
