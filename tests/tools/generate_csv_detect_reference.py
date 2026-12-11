"""Reference cases for the CSV delimiter detected with skipRows and header, in tests/core/test_csvDetect.ts: texts with
title rows, comment lines and quoted fields over several lines, and for each of the four delimiters the first row
pandas read_csv takes with that delimiter (the C engine, which counts records, not lines, for skiprows and header).

Run from the repository root:
    uv run --isolated --no-project --with pandas==3.0.5 python -I tests/tools/generate_csv_detect_reference.py && yarn format
It rewrites tests/core/fixtures/csv/pandas_detect.json. The seed is fixed and printed.

No field is empty and no line is blank, so the width of the row pandas pads to its column count is the row's own:
its fields up to the last that is not empty. read_csv(sep=None, engine="python") is not the reference here: it skips
physical lines, not records, before it sniffs, and it sniffs that one line with csv.Sniffer, another rule.
"""

import io
import json
import random
import sys
from pathlib import Path

import pandas as pd
from pandas.errors import ParserError

SEED = 1575
CASES = 240
DELIMITERS = [",", "\t", ";", "|"]
WIDEST = 64
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "csv" / "pandas_detect.json"
WORDS = ["a", "b", "x y", "1", "東京", "2.5"]
INNER = [",", ";", "\t", "|", "\n", "\r\n", '""']
COMMENT = "#"


def word(rng):
    return rng.choice(WORDS) + (rng.choice(DELIMITERS) + rng.choice(WORDS) if rng.random() < 0.2 else "")


def quoted(rng):
    inner = rng.choice(WORDS) + "".join(rng.choice(INNER) + rng.choice(WORDS) for _ in range(rng.randint(1, 3)))
    return '"' + inner + '"'


def record(rng):
    delimiter = rng.choice(DELIMITERS)
    fields = [quoted(rng) if rng.random() < 0.3 else word(rng) for _ in range(rng.randint(1, 4))]
    return delimiter.join(fields)


def case(rng):
    comment = COMMENT if rng.random() < 0.3 else None
    lines = [COMMENT + word(rng) if comment and rng.random() < 0.25 else record(rng) for _ in range(rng.randint(1, 6))]
    ending = rng.choice(["\n", "\r\n"])
    text = ending.join(lines) + (ending if rng.random() < 0.7 else "")
    return {"text": text, "skipRows": rng.randint(0, 3), "header": rng.choice([None, None, 1, 2, 3]), "comment": comment}


def first_taken(text, delimiter, skip_rows, header, comment):
    """The first row taken with `delimiter`, its padding cut off; None when read_csv refuses the text."""
    try:
        frame = pd.read_csv(io.StringIO(text), sep=delimiter, header=None, names=range(WIDEST), skiprows=skip_rows,
                            comment=comment, dtype=str, keep_default_na=False, engine="c")
    except (ParserError, pd.errors.EmptyDataError):
        return []
    rows = frame.values.tolist()
    index = (header or 1) - 1
    if index >= len(rows):
        return []
    row = rows[index]
    while row and row[-1] == "":
        row = row[:-1]
    return row


def main():
    print(f"seed {SEED}", file=sys.stderr)
    rng = random.Random(SEED)
    cases = []
    for _ in range(CASES):
        entry = case(rng)
        rows = {d: first_taken(entry["text"], d, entry["skipRows"], entry["header"], entry["comment"]) for d in DELIMITERS}
        entry["widths"] = [len(rows[d]) for d in DELIMITERS]
        cases.append(entry)
    OUT.write_text(json.dumps({"seed": SEED, "pandas": pd.__version__, "cases": cases}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
