# fix: XLOOKUP checks its arrays' shapes (#465)

## Problem

XLOOKUP answers whatever its return array holds at the match position, whatever the two arrays' shapes:

- `=XLOOKUP(5,A1:A5,A1:A4)` answers 5; a return array shorter than the lookup array answers `#N/A` only past its end.
- `=XLOOKUP(3,{1;3;5},{10,30,50})` pairs a column with a row.
- `=XLOOKUP(5,A1:B5,C1:C5)` searches a two-dimensional lookup array flattened row by row.

Microsoft's XLOOKUP page: the lookup array is one row or one column, and when the lookup and return arrays are different sizes XLOOKUP returns `#VALUE!`. The return array has as many rows as a column lookup array, or as many columns as a row lookup array.

## Change

- `src/engine/functions/xlookupShape.ts` (new, pure): `xlookupShapeError(lookup, result)`, over each array's rows and columns.
  - A lookup array of several rows and several columns is `#VALUE!`.
  - A column lookup array needs a return array of as many rows; a row lookup array, one of as many columns.
  - A single-cell lookup array is both a row and a column, and is left as it is.
- `lookup.ts` `xlookupHandler`: reads each array's shape (a range, a table a formula answers, or one value), and answers the shape error before searching, so `if_not_found` does not hide it.

## Scope

- Checked, already right: FILTER, SORTBY and SUMIFS refuse arrays of different sizes.
- Left as is:
  - XMATCH over a two-dimensional array; Microsoft's page does not say.
  - LOOKUP's result vector of another size; Excel is known to read past a shorter one.

## Tests

`tests/engine/test_xlookupShapes.ts`:
- the issue's cases, with `if_not_found` given;
- a table a formula answers;
- a generated property: over random lookup and return shapes, XLOOKUP is `#VALUE!` exactly when the shapes disagree, and otherwise answers what it did before.
