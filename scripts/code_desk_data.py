"""Project the textbook dictionary into the offline quiz's browser asset."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSET = ROOT / "browser/code-desk/reference-data.js"


def reference_script():
    book = json.loads((ROOT / "book/terms.json").read_text())
    # Keep each record on a separate line in the generated asset.
    sections = []
    for name, keys in [
        (
            "terms",
            "key english japanese areas domain definition_ja example_ja example_en",
        ),
        ("apps", "key english japanese area evidence_ja lab_ja term_keys"),
    ]:
        records = [{k: row[k] for k in keys.split()} for row in book[name]]
        sections.append(
            json.dumps(name)
            + ": [\n"
            + ",\n".join(
                json.dumps(row, ensure_ascii=False, separators=(",", ":"))
                for row in records
            )
            + "\n]"
        )
    payload = "{\n" + ",\n".join(sections) + "\n}"
    escaped = payload.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")
    return (
        "// Generated from book/terms.json by scripts/code_desk_data.py.\nconst quizReference = JSON.parse(`"
        + escaped
        + "`);\n"
    )


if __name__ == "__main__":
    ASSET.write_text(reference_script())
