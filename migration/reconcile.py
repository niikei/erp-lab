"""Compare an ERP Lab key-date extract with an external trial balance and open-item list."""

import argparse
from collections import Counter
import datetime as dt
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def unique_object(pairs):
    row = {}
    for key, value in pairs:
        if key in row:
            raise ValueError(f"duplicate JSON property {key}")
        row[key] = value
    return row


def load(path):
    return json.loads(path.read_text(encoding="utf8"), object_pairs_hook=unique_object)


def fields(obj, names):
    if not isinstance(obj, dict) or set(obj) != set(names.split()):
        raise ValueError(f"expected fields {names}")


def identifier(value):
    if not isinstance(value, str) or not value.strip() or not value.isprintable():
        raise ValueError(f"invalid key or reference: {value!r}")
    return value


def date(value):
    if dt.date.fromisoformat(value).isoformat() != value:
        raise ValueError(f"expected YYYY-MM-DD: {value}")


def indexed(mapping, group):
    values = mapping[group]
    if not isinstance(values, list):
        raise ValueError(f"{group} must be a list")
    result = {}
    for pair in values:
        fields(pair, "legacy target")
        legacy, target = identifier(pair["legacy"]), identifier(pair["target"])
        if legacy in result:
            raise ValueError(f"{group}: duplicate source key {legacy}")
        result[legacy] = target
    return result


def validate(source, mapping):
    fields(source, "company ledger currency key_date balances items")
    for name in ["company", "ledger", "currency"]:
        identifier(source[name])
    date(source["key_date"])
    fields(mapping, "accounts parties documents")
    accounts, parties, documents = (
        indexed(mapping, group) for group in ("accounts", "parties", "documents")
    )
    if len(set(documents.values())) != len(documents):
        raise ValueError("two legacy documents map to the same target document")
    seen_accounts, seen_items = set(), set()
    for group, seen, id_key in [
        ("balances", seen_accounts, "account"),
        ("items", seen_items, "document"),
    ]:
        if not isinstance(source[group], list):
            raise ValueError(f"{group} must be a list")
        for row in source[group]:
            is_item = group == "items"
            fields(
                row,
                "account debit credit"
                + (" document party reference document_date due" if is_item else ""),
            )
            key = identifier(row[id_key])
            if key in seen:
                raise ValueError(f"{group}: duplicate source key {key}")
            seen.add(key)
            if identifier(row["account"]) not in accounts:
                raise ValueError(f"missing G/L mapping for {row['account']}")
            debit, credit = row["debit"], row["credit"]
            if any(
                type(n) is not int or not 0 <= n <= 2**63 - 1 for n in (debit, credit)
            ) or (debit and credit):
                raise ValueError(f"{key}: invalid debit or credit balance")
            if not is_item:
                continue
            if key not in documents or identifier(row["party"]) not in parties:
                raise ValueError(f"{key}: missing document or partner mapping")
            if accounts[row["account"]] not in {"1100", "2000"} or debit == credit:
                raise ValueError(f"{key}: invalid domestic open item")
            if row["reference"] is not None:
                identifier(row["reference"])
            for col in ["document_date", "due"]:
                if row[col] is not None:
                    date(row[col])
    return accounts


def compare(db, source_path, mapping_path, binary):
    source, mapping = load(source_path), load(mapping_path)
    account_map = validate(source, mapping)
    raw = subprocess.check_output(
        [str(binary), "cutover-export", str(db), source["key_date"]],
        text=True,
        timeout=60,
    )
    target = json.loads(raw)
    for key in ("company", "ledger", "currency", "key_date"):
        if target[key] != source[key]:
            raise ValueError(
                f"scope differs for {key}: legacy {source[key]}, ERP {target[key]}"
            )
    missing = set(account_map.values()) - {row["account"] for row in target["balances"]}
    if missing:
        raise ValueError(f"unknown target G/L accounts: {sorted(missing)}")
    with tempfile.TemporaryDirectory() as temp:
        workspace = Path(temp)
        for name, data in [
            ("legacy", source),
            ("mapping", mapping),
            ("target", target),
        ]:
            (workspace / (name + ".json")).write_text(
                json.dumps(data, ensure_ascii=False), encoding="utf8"
            )
        sql = (ROOT / "migration/reconcile.sql").read_text()
        results = subprocess.run(
            ["duckdb", "-no-agent", "-bail", "-json"],
            input=sql,
            text=True,
            capture_output=True,
            cwd=workspace,
            timeout=60,
        )
        if results.returncode:
            raise ValueError(results.stderr.strip())
        rows = json.loads(results.stdout)
    counts = Counter(r["scope"] for r in rows)
    differences = [r for r in rows if r["expected"] != r["actual"]]
    print(
        f"{source['company']} · {source['ledger']} · {source['currency']} · {source['key_date']}"
    )
    for scope in ("source", "gl", "partner", "item"):
        errors = sum(1 for r in differences if r["scope"] == scope)
        print(f"{scope:<8} {counts[scope]:>3} field checks  {errors:>3} differences")
    if differences:
        print("scope\tkey\tfield\tlegacy\tERP")
        for r in differences:
            print(
                "\t".join(
                    "∅" if r[k] is None else str(r[k])
                    for k in ("scope", "record_key", "field", "expected", "actual")
                )
            )
    return 1 if differences else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("db", type=Path)
    parser.add_argument("source", type=Path)
    parser.add_argument("mapping", type=Path)
    parser.add_argument("--erp", type=Path, default=ROOT / "target/debug/erp")
    args = parser.parse_args()
    try:
        status = compare(args.db, args.source, args.mapping, args.erp.resolve())
    except (OSError, ValueError, TypeError, subprocess.SubprocessError) as error:
        print(error, file=sys.stderr)
        status = 2
    sys.exit(status)
