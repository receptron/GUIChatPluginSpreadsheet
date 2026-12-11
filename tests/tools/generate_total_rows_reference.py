# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy==2.5.2"]
# ///
"""Reference total rows for the data profile's total-row check (src/core/totalRows.ts), over tables
drawn from a fixed seed: an id column, amount columns and a label column, with typed subtotal and
grand-total rows mixed in (labelled or not, their id left blank or not) and rows that only look like
totals. A row is a total when each of its numbers equals numpy's nansum of its column over the rows
since the previous total (or over every data row above that is not a total), np.isclose with
rtol 1e-9 and atol 0, of two numbers or more, not every sum 0, and a label, two columns summed or its
key (a column left of the sums that every row summed holds a number in) left out says so.

Writes tests/engine/fixtures/total-rows-reference.json, which tests/core/test_totalRowsReference.ts
compares src/core/totalRows.ts against.
Regenerate with:  uv run tests/tools/generate_total_rows_reference.py && yarn format
"""

import json
import math
import random
import re
from pathlib import Path

import numpy as np

SEED = 20261211
CASES = 400
RTOL = 1e-9
OUT = Path(__file__).resolve().parents[1] / "engine" / "fixtures" / "total-rows-reference.json"
LABEL = re.compile(r"^(?:grand\s+|sub-?\s?)?totals?\b|^sum\b|^(?:合計|小計|総計|総合計)", re.IGNORECASE)
LABELS = ["Total", "Subtotal", "Grand total", "合計", "小計", "Sum", "TOTAL:", "note", ""]


def addend(cell):
    return cell if isinstance(cell, (int, float)) and not isinstance(cell, bool) else None


def column_sum(table, column, segment):
    terms = [addend(table[i][column]) for i in segment]
    values = np.array([math.nan if t is None else t for t in terms], dtype=float)
    return float(np.nansum(values)), sum(t is not None for t in terms)


def texts(row):
    return [c for c in row if isinstance(c, str) and c.strip() != ""]


def summed_columns(table, index, segment):
    row = table[index]
    columns = [c for c in range(len(row)) if addend(row[c]) is not None]
    if not columns:
        return None
    for c in columns:
        total, count = column_sum(table, c, segment)
        if count < 2 or not np.isclose(row[c], total, rtol=RTOL, atol=0):
            return None
    if all(row[c] == 0 for c in columns):
        return None
    labelled = any(LABEL.match(t.strip()) for t in texts(row))
    key_left_out = any((row[c] is None or isinstance(row[c], str)) and all(addend(table[i][c]) is not None for i in segment) for c in range(min(columns)))
    return columns if len(columns) >= 2 or labelled or key_left_out else None


def total_rows(table):
    found, out = [], []
    for index in range(len(table)):
        since_last = list(range((found[-1] + 1) if found else 0, index))
        sub = summed_columns(table, index, since_last)
        hit = (since_last, False, sub) if sub is not None else None
        if hit is None and found:
            above = [i for i in range(index) if i not in found]
            grand = summed_columns(table, index, above)
            skips_totals = bool(above) and any(above[0] < f < above[-1] for f in found)
            hit = (above, skips_totals, grand) if grand is not None else None
        if hit is None:
            continue
        found.append(index)
        row_texts = texts(table[index])
        out.append({"index": index, "label": row_texts[0] if row_texts else None, "summed": hit[0], "overTotals": hit[1], "cols": hit[2]})
    return out


def amount(rng):
    return rng.choice([round(rng.uniform(-50, 500), 2), rng.randint(0, 40), None, "n/a"])


def total_row(rng, table, segment, amounts):
    row = [None if rng.random() < 0.7 else len(table) + 1, rng.choice(LABELS)]
    for c in range(2, 2 + amounts):
        total = sum(addend(table[i][c]) or 0 for i in segment)
        row.append(round(total, 2) if rng.random() < 0.9 else total + 1)
    return row


def table_of(rng):
    amounts = rng.randint(1, 3)
    table, start, typed_totals = [], 0, []
    for _ in range(rng.randint(2, 12)):
        if len(table) - start >= 2 and rng.random() < 0.25:
            typed_totals.append(len(table))
            table.append(total_row(rng, table, range(start, len(table)), amounts))
            start = len(table) if rng.random() < 0.7 else start
            continue
        table.append([len(table) + 1, rng.choice(["a", "b", "c d", ""]), *[amount(rng) for _ in range(amounts)]])
    if rng.random() < 0.5 and len(table) >= 2:
        table.append(total_row(rng, table, [i for i in range(len(table)) if i not in typed_totals], amounts))
    return table


def main():
    rng = random.Random(SEED)
    cases = []
    for _ in range(CASES):
        table = table_of(rng)
        cases.append({"table": table, "totals": total_rows(table)})
    OUT.write_text(json.dumps({"seed": SEED, "numpy": np.__version__, "cases": cases}, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
