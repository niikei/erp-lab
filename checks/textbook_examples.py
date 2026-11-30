"""Execute the printed shell and dictionary examples on a disposable set of ledgers."""

import argparse
import json
import re
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]


def run(args, directory, **options):
    return subprocess.run(
        args, cwd=directory, text=True, capture_output=True, timeout=60, **options
    )


def checked(args, directory):
    reply = run(args, directory)
    if reply.returncode:
        raise RuntimeError(f"{shlex.join(list(map(str, args)))}\n{reply.stderr}")
    return reply.stdout


def fixed_inputs(directory):
    # This worksheet asks the reader to copy LAB1 and remove the bank's credit assignment.
    version = json.loads((ROOT / "config/industrial-fsv.json").read_text())
    next(item for item in version["items"] if item["id"] == "L.OD")["credit"] = []
    (directory / "training-fsv.json").write_text(json.dumps(version))


def serve_once(binary, args, directory):
    assert args[-1] == "0", "use an available port in the workbook"
    proc = subprocess.Popen(
        [binary, *args], cwd=directory, text=True, stdout=subprocess.PIPE
    )
    try:
        url = proc.stdout.readline().strip().split()[-1]
        with urlopen(url + "/api/context", timeout=5) as response:
            assert json.load(response)["company"] == "L001"
    finally:
        proc.terminate()
        proc.wait(timeout=5)


def run_example(args, directory, binary):
    if args[:3] == ["mise", "run", "erp"]:
        event = args[3:]
        if event[0] == "serve":
            serve_once(binary, event, directory)
            return
        if event[0] == "statement" and event[-1] == "summary":
            result = run([binary, *event], directory)
            assert result.returncode and "unassigned accounts (1000)" in result.stderr
            # Complete the prescribed repair, then repeat the printed report.
            (directory / event[3]).write_bytes(
                (ROOT / "config/industrial-fsv.json").read_bytes()
            )
        checked([binary, *event], directory)
    elif args == ["mise", "exec", "--", "cargo", "build", "--locked", "--bin", "erp"]:
        checked([binary, "help"], directory)
    elif (
        args[:4] == ["mise", "exec", "--", "python3"]
        and args[4] == "migration/reconcile.py"
    ):
        result = run(
            [sys.executable, ROOT / args[4], *args[5:], "--erp", binary], directory
        )
        if args[-1] == "migration/review-mapping.json":
            assert result.returncode == 1 and "A-R1\tdue" in result.stdout, result
        else:
            assert result.returncode == 0, result
    elif args[:2] == ["python3", "exam/recovery.py"]:
        result = checked(
            [sys.executable, ROOT / args[1], *args[2:], "--erp", binary], directory
        )
        if args[2] == "accept":
            assert result.count("PASS  ") == 6 and "FAIL" not in result
    elif args[:2] == ["python3", "exam/grade.py"]:
        # Between the starter and grading blocks the learner records the October evidence.
        checked([binary, "run", args[2], ROOT / "exam/answers/solution.erp"], directory)
        assert checked(
            [sys.executable, ROOT / args[1], *args[2:], "--erp", binary], directory
        ).endswith("100/100\n")
    elif args[:2] == ["python3", "exam/year_end.py"]:
        tool = [sys.executable, ROOT / args[1]]
        if args[2] == "grade":
            answer = checked([*tool, "answer", args[3], "--erp", binary], directory)
            solution = directory / "winter-answer.erp"
            solution.write_text(answer)
            checked(
                [binary, "run", directory / args[3] / "ledger.db", solution], directory
            )
        result = checked([*tool, *args[2:], "--erp", binary], directory)
        if args[2] == "grade":
            assert result.endswith("100/100\n")
    else:
        raise ValueError(f"unrecognized printed command {args}")


def exercise(binary):
    commands = sql_blocks = 0
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        # Relative fixture names are the same ones printed in the book.
        for name in ("cases", "exam", "migration"):
            (directory / name).symlink_to(ROOT / name, target_is_directory=True)
        fixed_inputs(directory)
        for source in sorted((ROOT / "book").glob("*.typ")):
            for language, body in re.findall(
                r"```(sh|sql)\n(.*?)\n```", source.read_text(), re.S
            ):
                if language == "sql":
                    reply = run(
                        [
                            "duckdb",
                            "-readonly",
                            "-bail",
                            ROOT / "book/dictionary.duckdb",
                        ],
                        directory,
                        input=body,
                    )
                    assert reply.returncode == 0, reply.stderr
                    sql_blocks += 1
                else:
                    for line in body.splitlines():
                        if line and not line.lstrip().startswith("#"):
                            try:
                                run_example(shlex.split(line), directory, binary)
                            except Exception as exc:
                                raise RuntimeError(f"{source.name}: {line}") from exc
                            commands += 1
    print(
        f"{commands} textbook command lines and {sql_blocks} DuckDB block(s) verified."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    exercise(parser.parse_args().binary.resolve())
