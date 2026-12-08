"""Run the unchanged Python exam rules against the Rust/Wasm posting engine."""

import json
from pathlib import Path

import grade
from year_end import Case, assess


def wasm_erp(action, path, *args):
    from local_erp import execute

    fields = [str(a) for a in args] + ["", ""]
    try:
        return execute(action, str(path), fields[0], fields[1])
    except Exception as error:
        raise grade.EvidenceError(str(error)) from error


def worksheet(seed):
    return json.dumps(Case.generate(seed).worksheet(), ensure_ascii=False)


def assess_snapshot(seed):
    source = Path("/exam/submission.db")
    if seed:
        with grade.snapshot_of(source, wasm_erp) as saved, grade.readonly(saved) as db:
            marks = assess(Case.generate(seed), wasm_erp, db, saved)
    else:
        marks = [
            (points, rubric[0], label, reason)
            for (points, label, reason), rubric in zip(
                grade.grade(source, wasm_erp), grade.RUBRIC
            )
        ]
    return json.dumps(
        [
            dict(points=p, maximum=m, label=label, reason=reason)
            for p, m, label, reason in marks
        ],
        ensure_ascii=False,
    )
