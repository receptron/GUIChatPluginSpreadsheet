"""Reference texts for tests/core/test_jsonExport.ts: what pandas DataFrame.to_json(orient="records") writes, and with
lines=True, for generated tables, which the JSON export must write byte for byte.

Run from the repository root:
    uv run --with pandas==3.1.2 python3 -I tests/tools/generate_json_export_reference.py && yarn format
It rewrites tests/core/fixtures/json-export/pandas_to_json.json. The seed is fixed and printed.

Each table is an object-dtype DataFrame, so each value is written by its own type, as the export writes a cell. A value
is stored typed: {"i": n} a whole number within JavaScript's safe integers (a Python int, as the export writes it),
{"f": x} any other number (a Python float; "nan", "inf" and "-inf" as text), {"s": text}, {"b": logical}, {"d": ms} a
date given as its milliseconds since 1970 (a pandas Timestamp), and null a blank.
"""

import json
import math
import random
import sys
import warnings
from pathlib import Path

import pandas as pd

SEED = 1673
CASES = 120
SAFE = 2**53 - 1
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "json-export" / "pandas_to_json.json"
TEXTS = ["East", "a/b", 'q"uote', "back\\slash", "line\nbreak", "tab\there", "\x01\x1f\x7f", "ünï", "東京", "😀", "</x>", "", " "]
BOUNDARIES = [1e16, 1e16 - 2, 1e16 + 2, 1e-15, 1e-15 * 0.999, 5e-11, 1.5e-10, 2.5e-10, 0.99999999995, 0.999999999949, 1e21, 5e-324, 1.7976931348623157e308]


def number(rng):
    kind = rng.random()
    if kind < 0.15:
        return rng.choice(BOUNDARIES) * rng.choice([1, -1])
    if kind < 0.25:
        return float(rng.randint(-10**6, 10**6))
    if kind < 0.3:
        return float(rng.randint(1, 9) * 10 ** rng.randint(16, 22) + rng.choice([0, 5 * 10 ** rng.randint(5, 8)]))
    return rng.choice([1, -1]) * 10 ** rng.uniform(-20, 25)


def stored_number(value):
    if value == int(value) and abs(value) <= SAFE:
        return {"i": int(value)}
    return {"f": value}


def value(rng):
    kind = rng.random()
    if kind < 0.45:
        return stored_number(number(rng))
    if kind < 0.65:
        return {"s": rng.choice(TEXTS) + rng.choice(TEXTS)}
    if kind < 0.72:
        return {"b": rng.random() < 0.5}
    if kind < 0.8:
        return {"d": rng.randint(-2209161600000, 4102444800000)}
    if kind < 0.83:
        return {"f": rng.choice(["nan", "inf", "-inf"])}
    return None


def python_value(stored):
    if stored is None:
        return None
    if "i" in stored:
        return stored["i"]
    if "f" in stored:
        return float(stored["f"])
    if "d" in stored:
        return pd.Timestamp(stored["d"], unit="ms")
    return stored["s"] if "s" in stored else stored["b"]


def table(rng):
    width = rng.randint(1, 4)
    keys = rng.sample(["id", "name", "amount", "a/b", "ünï", 'q"', "2024", "東京", "x y"], width)
    rows = [[value(rng) for _ in range(width)] for _ in range(rng.randint(0, 5))]
    return keys, rows


def written(keys, rows):
    frame = pd.DataFrame([[python_value(v) for v in row] for row in rows], columns=keys, dtype=object)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return frame.to_json(orient="records"), frame.to_json(orient="records", lines=True)


def main():
    print(f"seed {SEED}", file=sys.stderr)
    rng = random.Random(SEED)
    cases = []
    for _ in range(CASES):
        keys, rows = table(rng)
        records, lines = written(keys, rows)
        cases.append({"keys": keys, "rows": rows, "records": records, "lines": lines})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"pandas": pd.__version__, "seed": SEED, "cases": cases}, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(cases)} tables", file=sys.stderr)


main()
