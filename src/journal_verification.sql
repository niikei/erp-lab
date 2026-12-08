-- A submission freezes one version of the journal. Only a successful decision
-- creates a journal document, and each submitted version receives one decision.
CREATE TABLE verification_submissions (
    doc TEXT PRIMARY KEY REFERENCES documents(id),
    request TEXT NOT NULL REFERENCES documents(id),
    requester TEXT NOT NULL, processor TEXT NOT NULL CHECK(processor<>requester),
    posting_day TEXT NOT NULL, reference TEXT NOT NULL, document_day TEXT NOT NULL,
    line_args TEXT NOT NULL
) STRICT;
CREATE INDEX verification_by_request ON verification_submissions(request);
CREATE TABLE verification_decisions (
    doc TEXT PRIMARY KEY REFERENCES documents(id),
    submission TEXT NOT NULL UNIQUE REFERENCES verification_submissions(doc),
    status TEXT NOT NULL CHECK(status IN ('Rejected','Failed','Posted')),
    reason TEXT NOT NULL,
    journal TEXT UNIQUE REFERENCES documents(id),
    CHECK((status='Posted')=(journal IS NOT NULL))
) STRICT;
PRAGMA user_version=23;
