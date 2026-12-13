"""Reference rows for tests/core/test_fixedWidth.ts: the fields pandas read_fwf gives generated fixed-width texts,
which a csv sheet with fwf must take.

Run from the repository root:
    uv run --with pandas==3.1.2 python3 -I tests/tools/generate_fixed_width_reference.py && yarn format
It rewrites tests/core/fixtures/fixed-width/pandas_read_fwf.json. The seed is fixed and printed.

Each text is read with header=None, dtype=str and na_filter=False, so a field is the text pandas cut and stripped; a
field a short row lacks is "". Texts use LF or CRLF line ends (never a lone CR), and the three ways of giving columns:
colspecs (overlapping, with gaps, or running to the end of the line), widths, and "infer". A text pandas refuses (a
comment cutting the first row short, or no columns to parse) is recorded with its error and no rows.
"""

import io
import json
import random
import sys
from pathlib import Path

import pandas as pd

SEED = 1673
CASES = 300
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "fixed-width" / "pandas_read_fwf.json"
PIECES = ["a", "Bob", "12.50", "007", "-3", "x y", "Dé", "東京", "😀", "　", "#", "#c", "N/A", "\t", "TRUE"]


def field(rng, width):
    text = "".join(rng.choice(PIECES) for _ in range(rng.randint(0, 2)))
    return text[:width].ljust(width) if rng.random() < 0.7 else text[:width].rjust(width)


def line(rng, widths):
    kind = rng.random()
    if kind < 0.08:
        return ""
    if kind < 0.14:
        return " " * rng.randint(1, 6)
    text = "".join(field(rng, width) for width in widths)
    return text[: rng.randint(0, len(text))] if rng.random() < 0.15 else text


def layout(rng, widths):
    kind = rng.choice(["colspecs", "widths", "infer"])
    if kind == "widths":
        return {"widths": [w + rng.randint(-1, 1) or 1 for w in widths]}
    if kind == "infer":
        return {} if rng.random() < 0.5 else {"colspecs": "infer", "inferRows": rng.randint(1, 5)}
    total = sum(widths)
    spans = []
    for _ in range(rng.randint(1, 4)):
        start = rng.randint(0, total)
        spans.append([start, None if rng.random() < 0.15 else start + rng.randint(1, 8)])
    return {"colspecs": spans}


def case(rng):
    widths = [rng.randint(1, 7) for _ in range(rng.randint(1, 4))]
    lines = [line(rng, widths) for _ in range(rng.randint(0, 9))]
    end = rng.choice(["\n", "\r\n"])
    text = end.join(lines) + (end if lines and rng.random() < 0.8 else "")
    options = {"skipRows": rng.randint(0, 2), "skipFooter": rng.choice([0, 0, 1, 2]), "comment": rng.choice([None, None, "#"])}
    return {"text": text, "fwf": layout(rng, widths), **options}


def pandas_kwargs(entry):
    fwf = entry["fwf"]
    kwargs = {"header": None, "dtype": str, "na_filter": False, "skiprows": entry["skipRows"], "skipfooter": entry["skipFooter"]}
    if entry["comment"] is not None:
        kwargs["comment"] = entry["comment"]
    if "widths" in fwf:
        return {**kwargs, "widths": fwf["widths"]}
    if isinstance(fwf.get("colspecs"), list):
        return {**kwargs, "colspecs": [(start, end) for start, end in fwf["colspecs"]]}
    return {**kwargs, "colspecs": "infer", "infer_nrows": fwf.get("inferRows", 100)}


def read(entry):
    try:
        frame = pd.read_fwf(io.StringIO(entry["text"]), **pandas_kwargs(entry))
    except (pd.errors.ParserError, pd.errors.EmptyDataError, ValueError) as error:
        return {**entry, "error": type(error).__name__, "rows": []}
    rows = [["" if value is None or value != value else str(value) for value in row] for row in frame.values.tolist()]
    return {**entry, "rows": rows}


def main():
    print(f"seed {SEED}", file=sys.stderr)
    rng = random.Random(SEED)
    cases = [read(case(rng)) for _ in range(CASES)]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"pandas": pd.__version__, "seed": SEED, "cases": cases}, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(cases)} cases, {sum('error' in c for c in cases)} refused by pandas", file=sys.stderr)


main()
