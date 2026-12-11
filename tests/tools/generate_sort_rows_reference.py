# /// script
# requires-python = ">=3.10"
# dependencies = ["pandas==3.0.5", "numpy==2.5.2"]
# ///
"""Reference row orders for the sort edit op, from pandas itself: DataFrame.sort_values(by, ascending,
kind="stable", na_position="last") over tables drawn from a fixed seed.

Each table has an id column and one to three key columns of whole numbers or text, values repeating so ties
are common, and some cells missing (None: a blank cell, which Excel and pandas both put last in either
direction). Text is lower case only, since pandas compares text by code point and Excel without regard to case.
Each case sorts by one to three of the key columns, each ascending or descending.

Writes tests/core/fixtures/sort-rows-reference.json, which tests/core/test_sortRowsReference.ts compares the
op against exactly.
Regenerate with:  uv run tests/tools/generate_sort_rows_reference.py && yarn format
(the fixture is committed as yarn format writes it)
"""

import json
import random
from pathlib import Path

import pandas as pd

SEED = 1495
CASES = 60
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "sort-rows-reference.json"


def cell(rng: random.Random, kind: str):
    if rng.random() < 0.15:
        return None
    if kind == "number":
        return rng.randint(-3, 3)
    return rng.choice(["apple", "banana", "cherry", "item 10", "item 9", "b"])


def case(rng: random.Random) -> dict:
    rows = rng.randint(1, 12)
    kinds = [rng.choice(["number", "text"]) for _ in range(rng.randint(1, 3))]
    columns = {f"k{i}": [cell(rng, kind) for _ in range(rows)] for i, kind in enumerate(kinds)}
    frame = pd.DataFrame({"id": list(range(1, rows + 1)), **columns}, dtype=object)
    keys = rng.sample(list(columns), rng.randint(1, len(columns)))
    ascending = [rng.random() < 0.5 for _ in keys]
    ordered = frame.sort_values(by=keys, ascending=ascending, kind="stable", na_position="last")
    return {
        "rows": [[row["id"], *(row[name] for name in columns)] for _, row in frame.iterrows()],
        "by": [{"column": 1 + list(columns).index(key), "descending": not up} for key, up in zip(keys, ascending)],
        "order": [int(identifier) for identifier in ordered["id"]],
    }


def main() -> None:
    rng = random.Random(SEED)
    cases = [case(rng) for _ in range(CASES)]
    OUT.write_text(json.dumps({"pandas": pd.__version__, "seed": SEED, "cases": cases}) + "\n")


if __name__ == "__main__":
    main()
