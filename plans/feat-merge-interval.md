# Interval join: MERGE.INTERVAL (#1671)

Part of #1675. Ground truth: pandas 3.1.2, `left.merge(right, how="cross").query(...)` on the interval condition,
with `how="left"` restored through an indicator, from a committed generator under `tests/tools/`.

## Function

`MERGE.INTERVAL(left, right, value_col, lo_col, hi_col, how, [closed])`, not an Excel function, spills.

- `left` and `right` are tables with a header row. `value_col` names a column of `left`, `lo_col` and `hi_col`
  columns of `right`, by header text or 1-based number, as MERGE's keys are named.
- Each left row is joined to every right row whose interval holds its value, one output row each, as SQL's
  `JOIN … ON x BETWEEN lo AND hi`: in the left table's row order, then the right table's.
- `how`: "inner" keeps matched rows only; "left" also keeps each left row with no match, its right cells blank.
  Any other value is `#VALUE!`.
- `closed`: "left" (default, `lo <= x < hi`), "right" (`lo < x <= hi`), "both" or "neither", in any case.
- A blank `lo` or `hi` means unbounded on that side. A blank value matches no interval.
- `#VALUE!`: a `lo` above its `hi`; a value, `lo` or `hi` that is not a number or blank; a column name not in its header
  once; suffixed names pandas refuses. The output columns are every left column then every right column, clashing
  names suffixed `_x` / `_y` as a cross merge suffixes them.
- `#NUM!` for a join past the sheet, the rows counted before any is built.

## Where

- Rules: `src/engine/functions/table-merge-interval-math.ts` (pure: matching, pairs), reusing `joinedTable` from
  `table-merge-math.ts` for the header and rows.
- Handler and registration: `src/engine/functions/table-merge-interval.ts`, reading the tables through
  `sideArg` from `table-merge-args.ts`.

## Tests

- pandas fixture over generated pairs of tables: overlaps, gaps, touching bounds under each `closed`, blank bounds,
  blank values, `lo > hi`, text in the columns, clashing names, both `how`s.
- Rules in both directions, and a generated property with a printed seed: each output pair's value lies in its
  interval, and no left/right pair that holds is missing.
