# MERGEASOF, pandas' merge_asof (#1226)

Part of #1114. The second half of #1226, after MERGE on several keys with suffixes.

## Goal

Join each row of a table to the nearest row of another on an ordered number column, optionally within
groups: `pd.merge_asof(left, right, on, by, direction, suffixes)`.

## Design

`MERGEASOF(left, right, on, [by], [direction], [suffixes])`, its own function rather than a `how` of
MERGE, as pandas keeps `merge_asof` apart from `merge` (it has its own arguments and one row per left row).

- on: one key (a 1-based column number or a header), the same on both sides. Its column must hold
  numbers in ascending order on both tables with no blank; otherwise `#VALUE!` (pandas refuses unsorted
  keys, null keys and non-numeric keys).
- by: one key or an array, read and compared as MERGE's keys.
- direction: `backward` (default; last right row at or before), `forward` (first at or after),
  `nearest` (closer; the row before on a tie, as pandas), in any case.
- One row per left row in order; columns, sharing and suffixes as MERGE (on and by are the keys).
- Left out: pandas' `tolerance` and `allow_exact_matches`.

Code: `table-merge-asof-math.ts` (pure rules), `table-merge-asof.ts` (handler). MERGE's argument reading
moves to `table-merge-args.ts` and its joined-table builder is exported from `table-merge-math.ts`, so
both functions share them.

## Verification

- `tests/tools/generate_table_merge_asof_reference.py` asks pandas 3.0.5; `test_tableMergeAsofReference.ts`
  compares exactly (ties, repeats, empty sides, by keys with `1` beside `"1"` and blanks, refusals).
- A generated property test checks each answer row against a brute-force search of the right rows.
- MERGE unchanged: old-vs-new differential over generated MERGE formulas, every answer equal.
