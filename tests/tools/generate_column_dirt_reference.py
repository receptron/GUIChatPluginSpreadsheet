# /// script
# requires-python = ">=3.10"
# dependencies = ["pandas==3.0.5", "numpy==2.5.2"]
# ///
"""Reference answers for the dirt the data profile finds in a column, from pandas itself over columns
drawn from a fixed seed:

- texts: the folded spellings written more than one way, from series.str.strip().str.casefold() (the
  check the issue names: folded nunique() below nunique() means some value is written several ways);
- numbers: the positions outside the IQR fences, with the quartiles from series.quantile (linear), as
  OUTLIERS computes them.

Writes tests/engine/fixtures/column-dirt-reference.json, which tests/core/test_columnDirtReference.ts
compares src/core/spellingVariants.ts and src/core/columnOutliers.ts against.
Regenerate with:  uv run tests/tools/generate_column_dirt_reference.py && yarn format
"""

import json
import random
from pathlib import Path

import pandas as pd

SEED = 20261210
CASES = 300
OUT = Path(__file__).resolve().parents[1] / "engine" / "fixtures" / "column-dirt-reference.json"
WORDS = ["NY", "ny", "New York", "LA", "la", "Straße", "STRASSE", "aB", "ab", "x"]
PADS = ["", "", "", " ", "  ", "\t", " "]
FENCE = 1.5


def text(rng):
    return rng.choice(PADS) + rng.choice(WORDS) + rng.choice(PADS)


def number(rng):
    if rng.random() < 0.1:
        return rng.choice([-1, 1]) * rng.uniform(100, 10000)
    return round(rng.gauss(10, 3), rng.randint(0, 2))


def written_several_ways(texts):
    series = pd.Series(texts, dtype=object)
    folded = series.str.strip().str.casefold()
    counts = pd.DataFrame({"text": series, "key": folded}).drop_duplicates().groupby("key").size()
    return sorted(key for key, count in counts.items() if count > 1)


def outliers(values):
    series = pd.Series(values, dtype=float)
    lower, upper = series.quantile(0.25), series.quantile(0.75)
    fence = FENCE * (upper - lower)
    return [int(index) for index in series.index[(series < lower - fence) | (series > upper + fence)]]


def main():
    rng = random.Random(SEED)
    cases = []
    for _ in range(CASES):
        texts = [text(rng) for _ in range(rng.randint(1, 12))]
        numbers = [number(rng) for _ in range(rng.randint(1, 15))]
        cases.append({"texts": texts, "numbers": numbers, "expected": {"folded": written_several_ways(texts), "outliers": outliers(numbers)}})
    OUT.write_text(json.dumps({"seed": SEED, "pandas": pd.__version__, "cases": cases}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
