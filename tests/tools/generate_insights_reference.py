# /// script
# requires-python = ">=3.11"
# dependencies = ["pandas==3.0.5", "scipy==1.18.1", "statsmodels==0.15.0"]
# ///
"""Reference answers for the `insights` request, from pandas, scipy and statsmodels.

Writes tests/engine/fixtures/insights-reference.json, which tests/core/test_sheetInsights.ts compares
src/core/sheetInsights.ts against. Each case is a sheet with a header row: maybe a date column
(ISO date text), maybe a text column of a few levels, and number columns (some cells blank), one
pair related on purpose and the rest noise; the first case is the issue's example. For it:
- every pair of number columns over the rows both fill: scipy.stats.pearsonr and spearmanr;
- each number column over the date column: scipy.stats.linregress on days since the first date;
- each number column across the text column's levels: scipy.stats.f_oneway, groups in the order
  their levels first appear on rows holding a number, with the group means;
- statsmodels' multipletests(method="holm") over every p above (Pearson's for a pair) together.

Regenerate with:  uv run tests/tools/generate_insights_reference.py
"""

import datetime
import json
import random
from pathlib import Path

import pandas as pd
from scipy import stats
from statsmodels.stats.multitest import multipletests

SEED = 1448
CASES = 40
OUT = Path(__file__).resolve().parents[1] / "engine" / "fixtures" / "insights-reference.json"
MIN_ROWS = 3

EXAMPLE = """date,region,ads,visits,sales
2026-01-05,East,10,200,120
2026-01-12,West,12,260,150
2026-01-19,North,8,150,95
2026-01-26,East,15,300,160
2026-02-02,West,14,310,170
2026-02-09,North,9,160,100
2026-02-16,East,18,350,190
2026-02-23,West,16,330,185
2026-03-02,North,11,170,110
2026-03-09,East,20,400,210
2026-03-16,West,19,390,205
2026-03-23,North,13,190,125"""

rng = random.Random(SEED)


def example():
    lines = [line.split(",") for line in EXAMPLE.split("\n")]
    return [lines[0]] + [[row[0], row[1]] + [int(value) for value in row[2:]] for row in lines[1:]]


def generated():
    count = rng.randint(8, 30)
    start = datetime.date(2026, 1, 1)
    days = sorted(rng.sample(range(0, 400), count))
    levels = ["East", "West", "North", "South"][: rng.randint(2, 4)]
    base = [rng.gauss(0, 1) for _ in range(count)]
    slope = rng.choice([0, 0.02, 0.1])
    columns = {
        "planted": [round(10 + 5 * b + slope * d, 4) for b, d in zip(base, days)],
        "follows": [round(3 * b + rng.gauss(0, rng.choice([0.2, 1, 3])), 4) for b in base],
        "noise": [round(rng.gauss(50, 10), 4) for _ in range(count)],
    }
    if rng.random() < 0.5:
        columns["more"] = [round(rng.uniform(0, 100), 4) for _ in range(count)]
    for values in columns.values():
        for index in range(count):
            if rng.random() < 0.08:
                values[index] = None
    header = (["date"] if rng.random() < 0.8 else []) + (["region"] if rng.random() < 0.8 else []) + list(columns)
    rows = []
    for index in range(count):
        row = []
        if "date" in header:
            row.append((start + datetime.timedelta(days=days[index])).isoformat())
        if "region" in header:
            row.append(rng.choice(levels))
        row.extend(columns[name][index] for name in columns)
        rows.append(row)
    return [header] + rows


def frame(sheet):
    return pd.DataFrame(sheet[1:], columns=sheet[0])


def correlations(df, numbers):
    found = []
    for i, first in enumerate(numbers):
        for second in numbers[i + 1 :]:
            both = df[[first, second]].dropna()
            if len(both) < MIN_ROWS:
                continue
            pearson = stats.pearsonr(both[first], both[second])
            spearman = stats.spearmanr(both[first], both[second])
            found.append({"first": first, "second": second, "n": len(both), "r": float(pearson.statistic), "p": float(pearson.pvalue),
                          "rho": float(spearman.statistic), "rhoP": float(spearman.pvalue)})
    return found


def trends(df, numbers):
    if "date" not in df:
        return []
    found = []
    for column in numbers:
        both = df[["date", column]].dropna()
        days = (pd.to_datetime(both["date"]) - pd.to_datetime(both["date"]).min()).dt.days
        fit = stats.linregress(days, both[column])
        found.append({"col": column, "n": len(both), "slopePerDay": float(fit.slope), "p": float(fit.pvalue), "rSquared": float(fit.rvalue**2)})
    return found


def groups(df, numbers):
    if "region" not in df:
        return []
    found = []
    for column in numbers:
        both = df[["region", column]].dropna()
        order = list(dict.fromkeys(both["region"]))
        samples = [both[both["region"] == level][column] for level in order]
        test = stats.f_oneway(*samples)
        means = [{"level": level, "mean": float(sample.mean()), "n": len(sample)} for level, sample in zip(order, samples)]
        found.append({"by": "region", "col": column, "n": len(both), "f": float(test.statistic), "p": float(test.pvalue), "means": means})
    return found


def case(sheet):
    df = frame(sheet)
    numbers = [name for name in sheet[0] if name not in ("date", "region")]
    result = {"correlations": correlations(df, numbers), "trends": trends(df, numbers), "groups": groups(df, numbers)}
    tested = result["correlations"] + result["trends"] + result["groups"]
    for each, adjusted in zip(tested, multipletests([each["p"] for each in tested], method="holm")[1].tolist()):
        each["adjusted"] = adjusted
    return {"rows": sheet, "tests": len(tested), **result}


def main():
    cases = [case(example())] + [case(generated()) for _ in range(CASES)]
    lines = ",\n".join(f"  {json.dumps(each)}" for each in cases)
    OUT.write_text(f'{{"pandas": "3.0.5", "scipy": "1.18.1", "statsmodels": "0.15.0", "seed": {SEED}, "cases": [\n{lines}\n]}}\n')


main()
