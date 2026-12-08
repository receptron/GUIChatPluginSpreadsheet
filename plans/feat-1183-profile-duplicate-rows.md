# feat: the data profile names duplicate data rows (#1183)

The profile (#620) lists a sheet's problems: header names given twice, and data under a blank header. Two data rows
holding the same values are not among them, so an agent cannot see a row entered twice without comparing rows itself,
and a doubled row doubles its share of every total.

## What changes

- **`src/core/duplicateRows.ts`** (new, pure): given each data row's values, the groups of rows that hold the same
  values, each group in row order, groups ordered by their first row. A fully blank row is in no group: it is a gap in the table, not a row entered twice, so the profile does
  not name it, where `DROPDUPLICATES` keeps one of several. That is the one place the two differ.
- **What "the same" is**: the calculated values compared as `DROPDUPLICATES` compares them (`exactIdentity`, pandas'
  rule): exact text, so `"A"` and `"a"` differ, and a number never equals text. The profile's duplicates are then
  the rows `DROPDUPLICATES` over the same table would drop, empty rows apart, which is the fix an agent reaches for. A formula
  cell counts by its value, so `=C7*D7` and `=C8*D8` with equal values are equal. A blank cell is compared as empty
  text, as `DROPDUPLICATES` reads a range's blank.
- **Which rows and columns**: the data rows of the used range (below the header row when there is one), every column
  of the range, not only the profiled ones. With or without a header row.
- **`dataProfile.ts`**: `problems` gains a line per group after the header problems:
  `rows 7 and 8 hold the same values`, `rows 3, 9 and 12 hold the same values`; a group past `ERROR_SAMPLES` rows
  names the first ones and counts the rest. The existing `problemsText` already names the first problems and counts
  the rest, and the profile's length bound already covers the problems.
- **Cost**: one identity per row and one map pass, so linear in the cells.
- Docs: README's profile section and the `profile` parameter description; the ChangeLog is written at release.

- **Numbers written as text** (`"15"`) are left out of the tests: the calculated grid the profile reads keeps them as
  text while formulas, `DROPDUPLICATES` included, read their number. That disagreement is #1184, settled there.

## Not changed

- Header problems and their order.
- `DROPDUPLICATES` itself.
