-- Within one company and currency, an approved proposal can be executed once.
CREATE TABLE payment_proposals (
    doc TEXT PRIMARY KEY REFERENCES documents(id),
    supplier TEXT NOT NULL,
    next_run TEXT NOT NULL
) STRICT;
CREATE TABLE payment_proposal_rows (
    proposal TEXT NOT NULL REFERENCES payment_proposals(doc),
    invoice TEXT NOT NULL REFERENCES items(doc),
    due TEXT NOT NULL,
    face INTEGER NOT NULL CHECK(face > 0),
    credit INTEGER NOT NULL CHECK(credit >= 0 AND credit <= face),
    notes TEXT NOT NULL CHECK(json_valid(notes) AND json_type(notes) = 'array'),
    control TEXT REFERENCES payment_controls(doc),
    terms TEXT REFERENCES discount_terms(doc),
    discount INTEGER NOT NULL CHECK(discount >= 0 AND discount <= face-credit),
    disposition TEXT NOT NULL CHECK(disposition IN
        ('due-before-next-run','discount-expires','credit-offset','blocked','wait','review-rounding')),
    PRIMARY KEY(proposal, invoice)
) STRICT;
CREATE TABLE payment_runs (
    doc TEXT PRIMARY KEY REFERENCES documents(id),
    proposal TEXT NOT NULL UNIQUE REFERENCES payment_proposals(doc)
) STRICT;
CREATE TABLE payment_run_entries (
    run TEXT NOT NULL REFERENCES payment_runs(doc),
    invoice TEXT NOT NULL REFERENCES items(doc),
    payment TEXT NOT NULL UNIQUE REFERENCES documents(id),
    PRIMARY KEY(run,invoice)
) STRICT;
PRAGMA user_version=15;
