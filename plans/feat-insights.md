# feat: insights in the reply (#1448)

## Goal

An `insights` request on create (`true`, or a list of sheet names) adds the relationships in each sheet's table to the reply. Each comes with its statistic, p value and n, and the p values are adjusted (Holm) for how many tests were run on the sheet. The workbook is not changed.

## Rules

The table is the one `profile` reads: used range, header row and date reading are shared with `dataProfile.ts`, not rebuilt.

- **Number columns**: columns whose values are all numbers that are not dates (blanks allowed) and whose header is not blank. A column of one value is left out and named as constant.
- **Correlations**: for every pair of number columns, the rows where both hold numbers.
  - Pearson r and its p (CORREL.TEST's math), with Spearman's rho and p beside it.
  - Fewer than 3 such rows: not tested, and counted.
  - Listed largest |r| first.
- **Trends**: over the first date column, each number column's least-squares slope per day, its p (the same t test as linregress) and r². Listed by adjusted p.
- **Group differences**: a text column with between 2 and a capped number of levels, and fewer levels than rows (an id column is left out). For each number column, a one-way ANOVA (ANOVA.TEST's math, its F lifted out next to it) with the group means. Listed by adjusted p.
- **Derived pairs**: a pair where one column's formulas read the other (directly or through other columns of the sheet, from the reader index `dependents` uses) is not tested. It is named as derived.
- **Adjustment**: Holm (PADJUST's math) over every p tested on the sheet (each correlation's Pearson p, trends, ANOVAs). The reply states how many tests that was. Each result says whether it is significant at 0.05 after adjustment; a trend that is not is written as no clear trend.
- **Caps**: listed correlations, trends and group differences are capped with the rest counted; sheets past a character limit are counted.

## Files

- `src/core/insightsRequest.ts`: parsing via `askedSheets("insights", raw)`, in its own file.
- `src/core/dataProfile.ts`: export the table reading (used range, header, cells of each column) for reuse.
- `src/core/sheetInsights.ts`: the computation.
- `src/core/insightsNote.ts`: the text.
- `src/engine/functions/hypothesis-tests-math.ts`: one-way ANOVA's F lifted out; ANOVA.TEST unchanged.
- Wiring in plugin.ts, types.ts, the tool schema in definition.ts (not SYSTEM_PROMPT), and README.

## Verification

- Fixture script `tests/tools/generate_insights_reference.py`, run with `uv run`, pinned to pandas 3.0.5, scipy 1.18.1 and statsmodels 0.15.0. It covers the issue's example plus generated sheets (a planted relationship and noise). It writes the reference JSON that a test compares against.
- Property: in generated sheets, the planted pair is listed as significant and noise pairs are not.
- Edge cases: constant column, fewer than 3 rows, id column, dates as text, derived column.
- Old vs new replies are identical without `insights`.
