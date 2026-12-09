# MERGE on several keys, with suffixes (#1226)

Part of #1114. The as-of join of #1226 ships as its own function in a second PR (`MERGEASOF`, pandas'
`merge_asof`), so this PR covers the keys and the suffixes.

## Goal

`MERGE(A1:C13,B1:E13,{"grp","x"})` joins on both columns, as `pd.merge(on=["grp","x"])` does, and
`MERGE(…, {"_l","_r"})` names clashing columns with the given suffixes, as `suffixes=` does.

## Design

`MERGE(left, right, left_key, [right_key], [how], [suffixes])`

- `left_key` / `right_key`: one key as today, or an array or range of keys (each a 1-based column
  number or a header only one column has). The two lists must be as long as each other, else
  `#VALUE!` (pandas raises). A single key keeps today's reading exactly.
- Rows join when every key matches, each key compared as today (exact text, a number never equal to
  text, blanks equal to blanks). Outer sorts by the keys in order, each key by today's order.
- A key pair whose headers are equal shares one column, filled from whichever side the row has; a pair
  whose headers differ keeps both columns.
- `suffixes`: two cells, each text (a number is written as its text) or blank for no suffix. Anything
  else (one cell, three, a logical) is `#VALUE!`; an error is that error. A clash left with no suffix on
  either side is `#VALUE!` (pandas: "columns overlap but no suffix specified"); the existing duplicate
  checks still apply.

Rules stay in `table-merge-math.ts` (pure); argument reading in `table-merge.ts`.

## Verification

- `tests/tools/generate_table_merge_reference.py` asks pandas 3.0.5 over generated pairs of tables
  (duplicate keys, keys missing on one side, `1` beside `"1"`, blanks, one to three keys, suffixes,
  key lists of different lengths); `tests/engine/test_tableMergeReference.ts` compares exactly.
- Old-vs-new differential over generated single-key MERGE formulas: every answer equal.
- The existing `test_tableMerge.ts` stays green; generated property test extended to several keys.
