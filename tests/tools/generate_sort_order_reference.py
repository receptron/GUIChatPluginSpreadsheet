# /// script
# requires-python = ">=3.10"
# dependencies = ["pandas==3.1.2"]
# ///
"""Reference row orders for the sort edit op's custom-order and colour levels, from pandas itself:
DataFrame.sort_values(by, ascending, kind="stable", na_position="last") over tables drawn from a fixed seed.

Each table has an id column and one to three key columns of whole numbers or lower-case text, values repeating
so ties are common, some cells missing (None: a blank cell, last in either direction), and each key cell
carrying a fill colour and a text colour, or neither. Each case sorts by one to three of the key columns, each
level ascending or descending and one of:
- plain: by the value;
- order: a rank column from each value's position among the list's distinct entries (Index.get_indexer; lower-cased, since the op matches text
  without regard to case; the list as sent keeps mixed case), reversed when descending, a value in no category
  after every listed one, a blank missing (so last); then the value in the level's direction;
- fill / color: 0 for a cell whose colour is the one asked for and 1 for the rest (reversed when descending).

Writes tests/core/fixtures/sort-order-reference.json, which tests/core/test_sortOrderReference.ts compares the
op against exactly.
Regenerate with:  uv run tests/tools/generate_sort_order_reference.py && yarn format
(the fixture is committed as yarn format writes it)
"""

import json
import random
from pathlib import Path

import pandas as pd

SEED = 1750
CASES = 80
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "sort-order-reference.json"
WORDS = ["low", "medium", "high", "apple", "b"]
COLOURS = ["#ffff00", "#ff0000"]
COLOUR_SPELLINGS = {"#ffff00": ["#ffff00", "#FF0", "yellow"], "#ff0000": ["#ff0000", "red", "#F00"]}


def cell(rng: random.Random, kind: str):
    if rng.random() < 0.15:
        return None
    return rng.randint(-3, 3) if kind == "number" else rng.choice(WORDS)


def colour(rng: random.Random):
    return rng.choice([None, None, *COLOURS])


def order_list(rng: random.Random, kind: str) -> list:
    if kind == "number":
        listed = [rng.randint(-3, 3) for _ in range(rng.randint(1, 4))]
        return listed + (["1"] if rng.random() < 0.3 else [])
    return [rng.choice([word, word.upper(), word.title()]) for word in rng.sample(WORDS, rng.randint(1, 4))]


def matchable(value):
    return value.lower() if isinstance(value, str) else value


def order_rank(values: pd.Series, listed: list, descending: bool) -> pd.Series:
    categories = list(dict.fromkeys(matchable(value) for value in listed))
    codes = pd.Index(categories, dtype=object).get_indexer([None if value is None else matchable(value) for value in values])
    size = len(categories)
    ranks = [size if code < 0 else (size - 1 - code if descending else code) for code in codes]
    return pd.Series([None if value is None else rank for value, rank in zip(values, ranks)], dtype=object)


def colour_rank(colours: list, wanted: str, descending: bool) -> pd.Series:
    return pd.Series([int((found == wanted) == descending) for found in colours], dtype=object)


def level(rng: random.Random, kind: str) -> dict:
    form = rng.choice(["plain", "order", "order", "fill", "color"])
    if form == "order":
        return {"order": order_list(rng, kind)}
    if form in ("fill", "color"):
        wanted = rng.choice(COLOURS)
        return {form: rng.choice(COLOUR_SPELLINGS[wanted]), "wanted": wanted}
    return {}


def case(rng: random.Random) -> dict:
    rows = rng.randint(1, 12)
    kinds = [rng.choice(["number", "text"]) for _ in range(rng.randint(1, 3))]
    names = [f"k{i}" for i in range(len(kinds))]
    columns = {name: [cell(rng, kind) for _ in range(rows)] for name, kind in zip(names, kinds)}
    fills = {name: [colour(rng) for _ in range(rows)] for name in names}
    colors = {name: [colour(rng) for _ in range(rows)] for name in names}
    frame = pd.DataFrame({"id": list(range(1, rows + 1)), **columns}, dtype=object)
    keys = rng.sample(names, rng.randint(1, len(names)))
    by, sort_columns, ascending = [], [], []
    for key in keys:
        descending = rng.random() < 0.5
        form = level(rng, kinds[names.index(key)])
        wanted = form.pop("wanted", None)
        by.append({"column": 1 + names.index(key), "descending": descending, **form})
        if "order" in form:
            frame[f"rank_{key}"] = order_rank(frame[key], form["order"], descending)
            sort_columns += [f"rank_{key}", key]
            ascending += [True, not descending]
        elif wanted is not None:
            frame[f"rank_{key}"] = colour_rank(fills[key] if "fill" in form else colors[key], wanted, descending)
            sort_columns.append(f"rank_{key}")
            ascending.append(True)
        else:
            sort_columns.append(key)
            ascending.append(not descending)
    ordered = frame.sort_values(by=sort_columns, ascending=ascending, kind="stable", na_position="last")
    styles = [
        [None, *({**({"fill": fills[name][row]} if fills[name][row] else {}), **({"color": colors[name][row]} if colors[name][row] else {})} or None for name in names)]
        for row in range(rows)
    ]
    return {
        "rows": [[int(row["id"]), *(row[name] for name in names)] for _, row in frame.iterrows()],
        "styles": styles,
        "by": by,
        "order": [int(identifier) for identifier in ordered["id"]],
    }


def main() -> None:
    rng = random.Random(SEED)
    cases = [case(rng) for _ in range(CASES)]
    OUT.write_text(json.dumps({"pandas": pd.__version__, "seed": SEED, "cases": cases}) + "\n")


if __name__ == "__main__":
    main()
