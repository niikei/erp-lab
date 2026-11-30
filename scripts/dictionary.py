"""Build the published dictionary in a fresh database and compare it to the source."""

from pathlib import Path
import os
import subprocess
import tempfile


def build():
    root = Path(__file__).resolve().parents[1]
    book = root / "book"
    with tempfile.TemporaryDirectory(dir=book) as workspace:
        staged = Path(workspace) / "dictionary.duckdb"
        for source in ["dictionary.sql", "check-dictionary.sql"]:
            with (book / source).open("rb") as sql:
                subprocess.run(
                    ["duckdb", "-bail", staged], cwd=root, stdin=sql, check=True
                )
        os.replace(staged, book / staged.name)


if __name__ == "__main__":
    build()
