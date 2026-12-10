# TABLE.COMPARE: rows added, removed and changed between two versions of a table (#1453)

Part of #1444.

## Goal

`TABLE.COMPARE(old, new, key, [has_header])` spills one row per difference between two versions of
a table matched on key columns, as pandas' `merge(how="outer", indicator=True)` (which rows are on
one side only) plus `DataFrame.compare(result_names=("old", "new"))` (which values of the matched
rows changed).

## Design

- **Keys** are read and matched as MERGE reads and matches them (`table-merge-args.ts`,
  `table-merge-math.ts`): a 1-based column number or a header only one column has, or an array of
  them; keys compare by exact identity (blank equals blank, 1 never equals "1"). Each table finds its
  own key columns, so the key may sit in a different column on each side.
- **A key repeated on one side** is `#VALUE!`, as MERGE's validate "one_to_one" refuses it.
- **Rows** come in the order of MERGE's outer join (pandas' outer order, sorted by the keys). A row
  only in old is one row, status `removed`; only in new, `added`; in both, a row per changed column,
  status `changed`, with the column's name, the old value and the new value. Equal rows are left out.
- **Columns** other than the keys are matched by header (by position without a header). A column on
  one side only is named once, before the row differences, with status `removed column` or
  `added column`; its values are not compared. A non-key header that repeats on a side is `#VALUE!`
  (no way to say which column it matches).
- **Equality** is exact, as pandas' compare: a blank against a blank is equal (NaN against NaN),
  1 against "1" differs, text is case-sensitive, floating noise differs. A logical never equals a
  number, as MERGE's keys (pandas finds True == 1; deliberate, stated in the README).
- **has_header**: TRUE when left out (the issue's tables have headers). The answer's first row is
  the key headers, `status`, `column`, `old`, `new`. With FALSE there is no header row in or out,
  keys are column numbers and `column` is the column's number. No difference at all is the header
  alone, or `#CALC!` without one.
- **Size**: an answer past the sheet is `#NUM!`.

Rules are pure functions in their own file (`table-compare-math.ts`); argument reading in
`table-compare.ts`. MERGE's `keyColumn` is exported (no behaviour change); nothing else in MERGE
changes.

## Verification

- `tests/tools/generate_table_compare_reference.py` (pandas 3.0.5, `uv run`) draws pairs of tables
  with rows added, removed, reordered and edited, columns reordered, added and removed, one or two
  keys, blanks, 1 beside "1", floating noise and repeated keys; the expected rows come from pandas'
  outer merge with indicator and `compare` on the matched rows. `tests/engine/test_tableCompareReference.ts`
  compares the spill exactly.
- Unit tests in both directions (normal, empty, wrong type, errors, boundaries) and a seeded property
  test: the added and removed keys are the keys on one side only, and applying the changed cells to
  old's matched rows rebuilds new's.
