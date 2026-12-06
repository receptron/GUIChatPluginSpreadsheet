# feat: MERGE (#652)

Join two tables with header rows on a key column, as pandas' `merge(left, right, left_on, right_on, how)`.

## Shape

- `table-merge-math.ts` — pure rules: pairing rows per join, pandas' row order, the joined header (shared key column, `_x` / `_y` suffixes), `#VALUE!` for a suffix clash.
- `table-merge.ts` — argument reading (keys as column numbers or unique header names, `how` in any case) and registration.
- `tests/engine/test_tableMerge.ts` — pandas cases for each join and the edge cases, plus a generated row-count property (seed `TABLE_MERGE_SEED`).

## Decisions

- Keys compare exactly (type and value), as pandas does, with one exception: a logical never equals a number, as in `UNIQUE` and `DROPDUPLICATES`, where pandas finds `True == 1`. Blank keys match each other as NaN does.
- Outer joins sort by key as pandas does: numbers (a logical as 1 or 0), then text by code point, then blank keys.
- Every case where pandas raises (duplicate key label, suffix that repeats a column) is `#VALUE!`.
