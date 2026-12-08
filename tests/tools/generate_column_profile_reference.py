# /// script
# requires-python = ">=3.10"
# dependencies = ["pandas==3.0.5", "numpy==2.5.2"]
# ///
"""Reference column profiles for the data profile in the presentSpreadsheet reply, from pandas itself
over columns drawn from a fixed seed: the blanks (Series.isna().sum()), the numbers and texts, the
distinct values (Series.nunique(), where 1 and "1" are two), and the min, max and mean of the numbers.
Columns mix whole numbers, decimals, numeric and other texts and blanks; logicals are left out, since
pandas hashes True as 1 while the profile keeps them apart.

Writes tests/engine/fixtures/column-profile-reference.json, which tests/core/test_columnProfileReference.ts
compares src/core/columnProfile.ts against, the mean at a relative error of 1e-9.
Regenerate with:  uv run tests/tools/generate_column_profile_reference.py && yarn format
(the fixture is committed as yarn format writes it)
"""

import json
import random
from pathlib import Path

import pandas as pd

SEED = 20261208
CASES = 300
OUT = Path(__file__).resolve().parents[1] / "engine" / "fixtures" / "column-profile-reference.json"
TEXTS = ["x", "y", "1", "Z", "2.5"]


def cell(rng):
    kind = rng.random()
    if kind < 0.2:
        return None
    if kind < 0.5:
        return rng.randint(-5, 5)
    if kind < 0.8:
        return round(rng.uniform(-9, 9), rng.randint(0, 2))
    return rng.choice(TEXTS)


def profile(values):
    series = pd.Series(values, dtype=object)
    numbers = pd.Series([value for value in values if isinstance(value, (int, float))], dtype=float)
    summary = None if numbers.empty else [float(numbers.min()), float(numbers.max()), float(numbers.mean())]
    return {"blank": int(series.isna().sum()), "number": int(numbers.size),
            "text": sum(isinstance(value, str) for value in values), "distinct": int(series.nunique()), "numbers": summary}


def main():
    rng = random.Random(SEED)
    cases = []
    for _ in range(CASES):
        values = [cell(rng) for _ in range(rng.randint(1, 15))]
        cases.append({"values": values, "expected": profile(values)})
    OUT.write_text(json.dumps({"seed": SEED, "pandas": pd.__version__, "cases": cases}) + "\n")


if __name__ == "__main__":
    main()
