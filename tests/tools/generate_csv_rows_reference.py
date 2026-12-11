"""Reference CSV texts for tests/core/test_csvRows.ts: rows with too many or too few fields, comment lines and
comments ending a line, title rows to skip, a note above the header and a footer, with what pandas read_csv
reads from them: the rows it keeps when it skips the rows with too many fields, and the row it names first.

Run from the repository root:
    uv run --with pandas==3.0.5 python3 -I tests/tools/generate_csv_rows_reference.py && yarn format
It rewrites tests/core/fixtures/csv/pandas_rows.json. The seed is fixed and printed.

skipfooter needs pandas' Python engine, which reads a comment character inside quotes as a comment; the C engine
does not. So a case with a footer has no field holding the comment character, and the others use the C engine. The
row named is the C engine's, read without the footer (a footer here never has too many fields): the Python engine's
count of lines is off past some comment lines.
"""

import json
import math
import random
import re
import sys
from io import StringIO
from pathlib import Path

import pandas as pd
from pandas.errors import ParserError

SEED = 1537
CASES = 80
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "csv" / "pandas_rows.json"
WORDS = ["alpha", "東京", "d, inc", "a#b", "say \"hi\"", "x;y", "café", "売上"]
TITLES = ["Report generated 2025-01-01", "売上レポート", "Units: JPY"]
FOOTERS = ["Total,,70", "合計", "End of report"]


def quoted(field, delimiter, comment):
    needs = delimiter in field or '"' in field or (comment is not None and comment in field)
    return '"' + field.replace('"', '""') + '"' if needs else field


def words_for(comment, footer):
    return [w for w in WORDS if not (footer and comment is not None and comment in w)]


def data_fields(rng, words):
    amount = "" if rng.random() < 0.15 else str(rng.randint(-500, 5000))
    return [str(rng.randint(1, 99)), rng.choice(words), amount]


def body_line(rng, delimiter, comment, words, first):
    fields = data_fields(rng, words)
    kind = "good" if first else rng.choice(["good", "good", "good", "many", "few", "comment", "inline"])
    if kind == "comment" and comment is not None:
        return comment + rng.choice([" note", "", " a,b,c,d"])
    if kind == "many":
        fields = fields + [rng.choice(["EXTRA", "1", ""]) for _ in range(rng.randint(1, 2))]
    if kind == "few":
        fields = fields[: rng.randint(1, 2)]
    line = delimiter.join(quoted(f, delimiter, comment) for f in fields)
    return line + comment + "note" if kind == "inline" and comment is not None else line


def case_lines(rng, delimiter, comment, header, skip, footer):
    words = words_for(comment, footer)
    titles = [rng.choice(TITLES) for _ in range(skip)]
    above = [rng.choice(TITLES) for _ in range((header or 1) - 1)]
    heading = [delimiter.join(["id", "name", "amt"])] if header else []
    body = [body_line(rng, delimiter, comment, words, i == 0) for i in range(rng.randint(1, 9))]
    return titles + above + heading + body + [rng.choice(FOOTERS) for _ in range(footer)]


def cell(value):
    if isinstance(value, float) and math.isnan(value):
        return None
    return value.item() if hasattr(value, "item") else value


def read(text, request, bad_lines):
    footer = request.get("skipFooter", 0)
    header = request.get("header")
    return pd.read_csv(
        StringIO(text), sep=request["delimiter"], comment=request.get("comment"), skiprows=request["skipRows"],
        header=None if header is None else header - 1, skipfooter=footer, engine="python" if footer else "c",
        on_bad_lines=bad_lines, keep_default_na=False, na_values=[""], dtype=object,
    )


def first_bad_row(text, request):
    try:
        read(text, {**request, "skipFooter": 0}, "error")
        return None
    except ParserError as error:
        return int(re.search(r"in line (\d+)", str(error)).group(1))


def make_case(rng, index):
    delimiter = rng.choice([",", "\t"])
    comment = rng.choice([None, "#", ";"])
    header, skip, footer = rng.choice([None, 1, 1, 2]), rng.randint(0, 2), rng.choice([0, 0, 1, 2])
    text = "\n".join(case_lines(rng, delimiter, comment, header, skip, footer)) + "\n"
    request = {"delimiter": delimiter, "skipRows": skip}
    request.update({k: v for k, v in (("comment", comment), ("header", header), ("skipFooter", footer)) if v})
    df = read(text, request, "skip")
    values = [[cell(v) for v in row] for row in df.itertuples(index=False)]
    return {"name": f"rows-{index}", "text": text, "csv": request, "values": values, "firstBadRow": first_bad_row(text, request)}


def main():
    print(f"seed {SEED}, Python {sys.version.split()[0]}, pandas {pd.__version__}")
    rng = random.Random(SEED)
    cases = [make_case(rng, i) for i in range(CASES)]
    OUT.write_text(json.dumps({"seed": SEED, "pandas": pd.__version__, "cases": cases}, ensure_ascii=False) + "\n", encoding="utf-8")


main()
