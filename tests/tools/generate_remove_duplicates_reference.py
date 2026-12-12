"""Reference tables for tests/core/test_housekeepingEdits.ts: the rows pandas drop_duplicates(subset, keep="first")
keeps, which the removeDuplicates edit keeps.

Run from the repository root:
    uv run --with pandas==3.1.2 python3 -I tests/tools/generate_remove_duplicates_reference.py && yarn format
It rewrites tests/core/fixtures/housekeeping/pandas_drop_duplicates.json. The seed is fixed and printed.

Values are whole numbers, decimals, text in two cases and blanks (None, which pandas reads as NaN and counts as one
value, as a blank cell is). A column never holds both a number and a logical value, which pandas would compare as equal
(True == 1) and the edit, as DROPDUPLICATES does, would not, and never empty text, which a blank cell also reads as.
"""

import json
import random
import sys
from pathlib import Path

import pandas as pd

SEED = 1653
CASES = 60
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "housekeeping" / "pandas_drop_duplicates.json"
VALUES = [1, 2, 2.5, "a", "A", "b", "Widget", "widget", None]


def table(rng):
    rows = rng.randint(0, 12)
    width = rng.randint(1, 4)
    pool = rng.sample(VALUES, rng.randint(2, 4))
    return [[rng.choice(pool) for _ in range(width)] for _ in range(rows)], width


def case(rng):
    rows, width = table(rng)
    subset = sorted(rng.sample(range(width), rng.randint(1, width)))
    frame = pd.DataFrame(rows, columns=list(range(width)), dtype=object)
    kept = [int(index) for index in frame.drop_duplicates(subset=subset, keep="first").index] if rows else []
    return {"rows": rows, "columns": subset, "kept": kept}


def main():
    rng = random.Random(SEED)
    cases = [case(rng) for _ in range(CASES)]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"pandas": pd.__version__, "seed": SEED, "cases": cases}, ensure_ascii=False) + "\n")
    print(f"seed {SEED}: {len(cases)} cases, pandas {pd.__version__}", file=sys.stderr)


if __name__ == "__main__":
    main()
