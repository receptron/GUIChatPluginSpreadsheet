# MERGE: cross join, indicator column and validate (#1410)

Part of #1397. Extends the existing `MERGE` (no new function).

## Goal

`MERGE(left, right, left_key, [right_key], [how], [suffixes], [indicator], [validate])`, as
`pd.merge(how="cross")`, `indicator=` and `validate=` do.

## Design

- **how `"cross"`**: every left row with every right row, left rows in order, each with the right rows
  in order. Keys must be left out (`MERGE(A1:B3, D1:E3, , , "cross")`): pandas refuses `on` with a cross
  join, so a key is `#VALUE!`. A cross join is an inner join on no key at all (every row has the same
  empty key), which is how pandas builds it (a constant temporary key), so validate and indicator follow
  without a separate path. Clashing names take the suffixes as in any join.
- **indicator**: TRUE adds a last column `_merge`; text adds it under that name; FALSE, 0, blank or
  left out adds none. A number other than 0 reads as TRUE (a sheet's flag), where pandas only takes a
  logical or text. Each row says `left_only`, `right_only` or `both`. A name that is a header of either
  table is `#VALUE!`, as pandas refuses it; a name that a suffix produced is `#VALUE!` too, where pandas
  silently overwrites that column (deliberate divergence).
- **validate**: `"one_to_one"`/`"1:1"`, `"one_to_many"`/`"1:m"`, `"many_to_one"`/`"m:1"`,
  `"many_to_many"`/`"m:m"`, in any case. A side whose keys repeat where the choice says they must not
  is `#VALUE!` (pandas' MergeError); anything else is `#VALUE!`. Keys repeat by the same identity the
  join matches with (blank equals blank, 1 never equals "1").
- **size**: the joined rows are counted before any row is built; a table past the sheet
  (`fitsInSheet`) is `#NUM!`, as EXPLODE does. This applies to every join, since a many-to-many key
  join multiplies rows as a cross join does.

Each rule is a pure function in its own file: `table-merge-validate.ts`, `table-merge-indicator.ts`,
`table-merge-count.ts`; argument reading stays in `table-merge-args.ts`.

## Verification

- `tests/tools/generate_table_merge_options_reference.py` asks pandas 3.0.5 about generated pairs of
  tables over cross joins, indicators and validations (keys repeated on one side, both or neither);
  `tests/engine/test_tableMergeOptionsReference.ts` compares exactly. The existing MERGE fixture is
  untouched and stays green.
- Unit tests in both directions for each rule (normal, empty, wrong type, error values, boundaries),
  and a seeded property test: the cross join has left × right rows and the indicator counts add up.
- Old-vs-new differential over generated six-argument MERGE formulas: every answer equal, except a
  join past the sheet's size, now `#NUM!`.
