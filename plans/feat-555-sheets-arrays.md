# feat: SORTN, FLATTEN, COUNTUNIQUE and COUNTUNIQUEIFS from Google Sheets (#555)

Part of #551. Each answered `#NAME?`. ARRAY_CONSTRAIN, also in #555, waits for function names with underscores, which the engine cannot read yet (comment on #555).

## Rules

- `SORTN(range, [n=1], [display_ties_mode=0], [sort_column, is_ascending]…)`: a stable sort by the keys (a column number, or a reference — a single cell too — to a column as tall as the range; every column ascending when none is given), then the first n rows under the ties mode. Two rows are duplicates when their keys are equal (`cellIdentity`, text without case). Checked against every example on Google's SORTN page, which records the answers.
- `FLATTEN(range1, …)`: every cell, row by row, one column; a reference read with `getRangeGrid`, so a blank stays blank.
- `COUNTUNIQUE(value1, …)`: distinct `cellIdentity` values, blanks (null or empty text) left out, the first error the answer.
- `COUNTUNIQUEIFS(range, criteria_range, criterion, …)`: COUNTUNIQUE over `matchedValues` (exported from statistical-analysis.ts), the rows SUMIFS would read.

## Files

- `src/engine/functions/sheets-arrays-math.ts` (pure), `src/engine/functions/sheets-arrays.ts` (handlers).
- `tests/engine/test_sheetsArrays.ts`: Google's SORTN answers, both directions, generated properties (mode 0 is a prefix of the full sort; COUNTUNIQUE equals the rows of UNIQUE).
- `tests/engine/test_unionValues.ts`: the four are not union readers (Sheets has no union).
- README.

## Not confirmed

- COUNTUNIQUE comparing text without regard to case: Google's page does not say. It follows UNIQUE here.
