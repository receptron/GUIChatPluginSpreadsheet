"""Reference CSV cases for tests/core/test_csvReference.ts, written by Python's csv module and pandas.

Run from the repository root:
    python3 -I tests/tools/generate_csv_reference.py && yarn format
It rewrites tests/core/fixtures/csv/ csv_reader_cases.json (texts and the rows csv.reader reads from them: files csv.writer wrote,
and loose texts no writer would write) and pandas_frames.json (texts DataFrame.to_csv(index=False) wrote,
and the frame's values). The seed is fixed and printed, so the files are the same on every run.
"""

import csv
import io
import json
import math
import random
import sys
from pathlib import Path

import pandas as pd

SEED = 1082
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "csv"
PIECES = ["a", "b", "x y", " ", ",", ";", "\t", "|", '"', '""', "\n", "\r", "\r\n", "é", "日本", "1", "-2.5", "007", "TRUE", "=A1", "", "''"]
LOOSE_PIECES = ["a", "b", ",", '"', '""', "\n", "\r", "\r\n", " ", "\t"]


def field(rng):
    return "".join(rng.choice(PIECES) for _ in range(rng.randint(0, 4)))


def written_case(rng, index):
    delimiter = rng.choice([",", ",", "\t", ";", "|"])
    width = rng.randint(1, 5)
    rows = [[field(rng) for _ in range(width if rng.random() < 0.8 else rng.randint(1, 6))] for _ in range(rng.randint(1, 8))]
    buffer = io.StringIO(newline="")
    csv.writer(buffer, delimiter=delimiter, lineterminator=rng.choice(["\r\n", "\n"])).writerows(rows)
    text = ("\ufeff" if rng.random() < 0.2 else "") + buffer.getvalue()
    return {"name": f"written-{index}", "delimiter": delimiter, "text": text}


def loose_case(rng, index):
    text = "".join(rng.choice(LOOSE_PIECES) for _ in range(rng.randint(0, 24)))
    return {"name": f"loose-{index}", "delimiter": ",", "text": text}


def with_rows(case):
    body = case["text"][1:] if case["text"].startswith("\ufeff") else case["text"]
    case["rows"] = list(csv.reader(io.StringIO(body, newline=""), delimiter=case["delimiter"]))
    return case


WORDS = ["alpha", "Tokyo, Japan", 'say "hi"', "two\nlines", "007", "00123", "12345678901234567890", "2025-01-15", "naïve", "東京", " padded "]


def frame(rng, rows):
    return pd.DataFrame(
        {
            "id": [rng.randint(-10**6, 10**6) for _ in range(rows)],
            "ratio": [rng.choice([rng.uniform(-1e3, 1e3), rng.random() * 1e-6, 0.1 + 0.2, float("nan")]) for _ in range(rows)],
            "label": [rng.choice(WORDS) for _ in range(rows)],
            "flag": [rng.choice([True, False]) for _ in range(rows)],
        }
    )


def cell(value):
    if isinstance(value, float) and math.isnan(value):
        return None
    if hasattr(value, "item"):
        return value.item()
    return value


def frame_case(rng, index):
    df = frame(rng, rng.randint(1, 12))
    return {
        "name": f"pandas-{index}",
        "text": df.to_csv(index=False),
        "values": [list(df.columns)] + [[cell(v) for v in row] for row in df.itertuples(index=False)],
    }


def main():
    print(f"seed {SEED}, Python {sys.version.split()[0]}, pandas {pd.__version__}")
    rng = random.Random(SEED)
    reader_cases = [with_rows(written_case(rng, i)) for i in range(120)] + [with_rows(loose_case(rng, i)) for i in range(120)]
    frames = [frame_case(rng, i) for i in range(30)]
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "csv_reader_cases.json").write_text(json.dumps({"seed": SEED, "cases": reader_cases}) + "\n", encoding="utf-8")
    (OUT / "pandas_frames.json").write_text(json.dumps({"seed": SEED, "pandas": pd.__version__, "cases": frames}) + "\n", encoding="utf-8")


main()
