# feat: per-group series transforms (#1225)

Part of #1114.

## Goal

pandas `groupby(...).cumsum/rank/shift/diff/pct_change/cumcount` in one formula:

- `CUMSUM(values, [by])`
- `DIFF(values, [periods], [by])`, `PCTCHANGE(values, [periods], [by])`
- `SHIFT(values, [periods], [fill_value], [by])`
- `RANKS(values, [method], [ascending], [by])`
- new `CUMCOUNT(keys, [ascending])`: each point's 0-based position within its group (pandas `cumcount`)

A call without `by` (left out or empty) answers exactly what it does today.

## Rules

- `by` holds one key per point: for a column series, a range of the same height (several columns make a
  compound key); for a row series, a range of the same width (several rows). Another shape is `#VALUE!`.
- Keys compare as GROUPBY and UNIQUE compare cells (`cellIdentity`: text without regard to case; the
  number 1 and the text "1" differ).
- A blank key is a group of its own, as GROUPBY keeps a blank group (pandas `dropna=False`).
- An error among the keys is the answer, as an error in the series is.
- Each group is the series' points of that key, in their order; the function runs over each group as it
  runs over a whole series, and every answer goes back to its point.
- Errors the whole series would answer (a blank in CUMSUM, a fraction of a period, text in RANKS) are
  checked on the whole series first, so the error a grouped call answers is the one the ungrouped call does.
- CUMCOUNT: `ascending` FALSE counts from the end of each group (pandas `cumcount(ascending=False)`).
  Its keys are the rows of the range (columns as compound keys), or the cells of a single row.

## Layout

- `src/engine/functions/series-groups-math.ts` (pure): keys per point, groups in first-appearance order,
  the per-group runner, the cumulative count.
- `src/engine/functions/series-groups.ts`: the `by` argument reader and CUMCOUNT's registration.
- Existing handlers in series-fill.ts, series-transforms.ts and series-order.ts take the optional `by`.

## Verification

- Old-vs-new differential over generated inputs for the five functions without `by`, comparing whole answers.
- `tests/tools/generate_series_groups_reference.py` (pandas groupby, `dropna=False`, `sort=False`) writes
  `tests/engine/fixtures/series-groups-reference.json`; `tests/engine/test_seriesGroupsReference.ts`
  compares the engine against it.
- Unit tests of the pure rules, both directions, plus a generated property: a grouped answer equals the
  ungrouped answer of each group's own sub-series.
- Docs: README series section, SYSTEM_PROMPT list, documented-functions list.
