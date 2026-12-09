"""Reference CSV files for tests/core/test_csvOptions.ts: bytes in several encodings, with numbers written
with a decimal comma or group separators, missing-value markers, title rows to skip and a header, and the
values pandas read_csv reads from them with the matching options.

Run from the repository root:
    python3 -I tests/tools/generate_csv_options_reference.py && yarn format
It rewrites tests/core/fixtures/csv/pandas_options.json. The seed is fixed and printed.
"""

import base64
import json
import math
import random
import sys
from pathlib import Path

import pandas as pd

SEED = 1228
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "csv" / "pandas_options.json"
ENCODINGS = ["utf-8", "utf-8-sig", "cp932", "cp932", "utf-16"]
WORDS = ["東京", "大阪", "売上①", "～まで", "ｶﾀｶﾅ", "髙橋", "alpha", "Tokyo Japan", "café", "ﾃｽﾄ"]
HEADINGS = ["地域", "2024", "金額", "id", "メモ", "2025-01", "数量"]
MARKERS = ["N/A", "-", "なし", "NULL", "#N/A"]
TITLES = ["売上レポート", "Report", "出力日 2025年1月", "注記"]
SEPARATORS = [",", ".", " ", "'", " "]
GROUP = 3


def grouped(digits, thousands):
    if thousands is None:
        return digits
    head = len(digits) % GROUP or GROUP
    return thousands.join([digits[:head]] + [digits[i : i + GROUP] for i in range(head, len(digits), GROUP)])


def written(value, decimal, thousands, places):
    whole, _, fraction = f"{abs(value):.{places}f}".partition(".")
    text = grouped(whole, thousands) + (decimal + fraction if places else "")
    return ("-" if value < 0 else "") + text


def number_column(rng, rows, decimal, thousands, markers):
    places = rng.choice([0, 2, 3])
    values = [round(rng.uniform(-2e6, 2e6), places) for _ in range(rows)]
    fields = [written(v, decimal, thousands, places) for v in values]
    return [rng.choice(markers) if markers and rng.random() < 0.2 else f for f in fields]


def text_column(rng, rows, markers, encoding):
    words = [w for w in WORDS if encodable(w, encoding)]
    return [rng.choice(markers) if markers and rng.random() < 0.15 else rng.choice(words) for _ in range(rows)]


def quoted(field, delimiter):
    return f'"{field}"' if delimiter in field else field


def encodable(text, encoding):
    try:
        text.encode(encoding)
        return True
    except UnicodeEncodeError:
        return False


def options(rng, delimiter, encoding):
    decimal = rng.choice([".", ","])
    choices = [s for s in SEPARATORS if s not in (decimal, delimiter) and encodable(s, encoding)]
    thousands = rng.choice(choices + [None])
    markers = rng.sample(MARKERS, rng.randint(0, 3))
    return decimal, thousands, markers


def case_text(rng, delimiter, columns, header, skip):
    titles = [rng.choice(TITLES) for _ in range(skip)]
    above = [rng.choice(TITLES) for _ in range((header or 1) - 1)]
    heading = [delimiter.join(rng.sample(HEADINGS, len(columns)))] if header else []
    body = [delimiter.join(quoted(col[i], delimiter) for col in columns) for i in range(len(columns[0]))]
    return "\r\n".join(titles + above + heading + body) + "\r\n"


def cell(value):
    if isinstance(value, float) and math.isnan(value):
        return None
    return value.item() if hasattr(value, "item") else value


def read_back(text, delimiter, decimal, thousands, markers, header, skip):
    from io import StringIO

    # The C parser skips only a one-byte group separator, so a no-break space needs the Python parser.
    engine = "c" if thousands is None or thousands.isascii() else "python"
    return pd.read_csv(
        StringIO(text),
        engine=engine, sep=delimiter, decimal=decimal, thousands=thousands, na_values=markers + [""], keep_default_na=False,
        skiprows=skip, header=None if header is None else header - 1, float_precision="round_trip" if engine == "c" else None, skip_blank_lines=False,
    )


def make_case(rng, index):
    encoding = rng.choice(ENCODINGS)
    delimiter = rng.choice([",", ";", "\t"])
    decimal, thousands, markers = options(rng, delimiter, encoding)
    rows = rng.randint(1, 8)
    columns = [number_column(rng, rows, decimal, thousands, markers), text_column(rng, rows, markers, encoding), number_column(rng, rows, decimal, thousands, markers)]
    header, skip = rng.choice([None, 1, 1, 2]), rng.randint(0, 2)
    text = case_text(rng, delimiter, columns, header, skip)
    df = read_back(text, delimiter, decimal, thousands, markers, header, skip)
    values = ([[str(c) for c in df.columns]] if header else []) + [[cell(v) for v in row] for row in df.itertuples(index=False)]
    request = {"delimiter": delimiter, "decimal": decimal, "thousands": thousands, "naValues": markers, "skipRows": skip}
    if header:
        request["header"] = header
    return {"name": f"options-{index}-{encoding}", "encoding": encoding, "bytes": base64.b64encode(text.encode(encoding)).decode("ascii"), "csv": request, "values": values}


def main():
    print(f"seed {SEED}, Python {sys.version.split()[0]}, pandas {pd.__version__}")
    rng = random.Random(SEED)
    cases = [make_case(rng, i) for i in range(60)]
    OUT.write_text(json.dumps({"seed": SEED, "pandas": pd.__version__, "cases": cases}, ensure_ascii=False) + "\n", encoding="utf-8")


main()
