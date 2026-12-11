"""Reference tables for tests/core/test_jsonNormalize.ts: generated JSON records (nested objects, lists, nulls,
missing keys, keys holding the separator) flattened by pandas json_normalize with several sep and max_level values.

Run from the repository root:
    uv run --with pandas==3.0.5 python3 -I tests/tools/generate_json_normalize_reference.py && yarn format
It rewrites tests/core/fixtures/json/pandas_normalize.json. The seed is fixed and printed.
"""

import json
import math
import random
from pathlib import Path

import pandas as pd

SEED = 1534
CASES = 120
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "json" / "pandas_normalize.json"
KEYS = ["id", "user", "name", "city", "tags", "a", "b", "a.b", "x_y", "1", "値"]
# Few keys, spelled like flattened names under each sep, so flattened names collide with written ones.
TIGHT_KEYS = ["a", "b", "a.b", "a_b", "a/b", "b.a", ""]
TIGHT_CASES = 120
SEPS = [".", ".", "_", "/"]
LEVELS = [None, None, 0, 1, 2]
MAX_INT = 2**53


def leaf(rng):
    kind = rng.randrange(7)
    if kind == 0:
        return rng.randint(-MAX_INT // 2**20, MAX_INT // 2**20)
    if kind == 1:
        return round(rng.uniform(-1e6, 1e6), rng.randrange(4))
    if kind == 2:
        return rng.choice(["a", "東京", "007", "15", "", "x,y", "=SUM(A1)", "2025-01-15"])
    if kind == 3:
        return rng.random() < 0.5
    if kind == 4:
        return None
    if kind == 5:
        return [rng.choice([1, "p", None, {"k": 1}]) for _ in range(rng.randrange(3))]
    return {}


def value(rng, depth, keys):
    return obj(rng, depth + 1, keys) if depth < 3 and rng.random() < 0.35 else leaf(rng)


def obj(rng, depth, keys=KEYS):
    return {rng.choice(keys): value(rng, depth, keys) for _ in range(rng.randrange(1, 5))}


def record(rng, keys=KEYS):
    return None if rng.random() < 0.05 else obj(rng, 0, keys)


def plain(v):
    if isinstance(v, float) and math.isnan(v):
        return None
    return v


def case(rng, keys=KEYS):
    records = [record(rng, keys) for _ in range(rng.randrange(1, 6))]
    sep, level = rng.choice(SEPS), rng.choice(LEVELS)
    try:
        frame = pd.json_normalize(records, sep=sep, max_level=level)
    except (TypeError, AttributeError):
        # With max_level, pandas fails when a flattened name has written over an object still to flatten.
        return None
    # values, not itertuples: itertuples yields no rows for a frame with rows and no columns.
    rows = [[plain(v) for v in row] for row in frame.astype(object).values.tolist()]
    # The records as JSON text: a JavaScript object would put integer-like keys first and lose their order.
    return {"records": json.dumps(records, ensure_ascii=False), "sep": sep, "maxLevel": level, "columns": [str(c) for c in frame.columns], "rows": rows}


def main():
    print(f"seed {SEED}, pandas {pd.__version__}")
    rng = random.Random(SEED)
    cases = [case(rng) for _ in range(CASES)] + [case(rng, TIGHT_KEYS) for _ in range(TIGHT_CASES)]
    cases = [c for c in cases if c is not None]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"pandas": pd.__version__, "seed": SEED, "cases": cases}, ensure_ascii=False) + "\n", encoding="utf-8")


main()
