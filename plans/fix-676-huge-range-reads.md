# fix: a range covering most of the sheet in an aggregate answers at once (#676)

## Problem

`=SUM(B2:XFD1048576)` never finishes: every range read starts from `expandRangeOrCell`, which lists
one `{ row, col }` per cell of the area written, seventeen billion here, and the calculation runs out
of memory. Whole-column and whole-row references are bounded to the sheet first
(`wholeReferences.ts`); a range written corner to corner is not, so its cost follows the area written
instead of the data the sheet holds.

## Rule

A read that skips blank cells only needs the cells inside the grid: the sheet as written together
with the sheet as calculated, which a spilled table can widen. Every cell past both is blank, holds
no formula and no spill, and its read notes nothing for loop detection, so leaving it out changes no
answer. `src/engine/cellArea.ts` holds the rule as pure functions over a `CellArea` (rows and columns
0-based): `areaCells` lists all of an area, `areaCellsInGrid` only its part inside a `GridReach`, and
`isAreaInGrid` says whether all of it lies inside without listing it.

## Where it applies

- `rangeOrCellArea` (`formulaRefs.ts`): the area `expandRangeOrCell` would list, without listing it.
  `expandRange` and `expandRangeOrCell` now list through `areaCells`.
- `rangeReading.ts`:
  - the spills a read must wait for are found from the area's corners, not by scanning its cells;
  - the numeric read (`numericOnly`) and the new `getFilledRangeValues` (`skipBlanks`: the cells
    that are not blank, read as `getRangeValuesKeepingBlanks` reads them) visit only the cells in
    the grid; a cell in the grid is still read, so a traced pass notes the same reads;
  - `countFilledCells` (COUNTA) counts over the cells in the grid;
  - `valueOnlyEntryOf` decides "every cell is in the grid" before listing any.
- `collectNumbersOrError` (SUM, AVERAGE, MAX, MIN, STDEV, … through `overNumbers`) reads with
  `getFilledRangeValues`. It dropped every blank anyway: a blank read as `""`, and `isRangeNumber("")`
  is false.
- `customFunctions.ts` compares the area's size with its cell limit before listing the cells.

## Left out

Reads with one entry per cell keep listing the whole area: `getRangeValuesRaw`,
`getRangeValuesKeepingBlanks` (criteria ranges, COUNTBLANK, lookups that are not `valueOnlyRange`),
`getRangeGrid`, and a range answered as a table (`=1+B2:D1048576`). Their answer has as many entries
as the area has cells, so they need another representation. Not part of this change.

## Verification

- `tests/engine/test_cellArea.ts`: the rule both ways, plus generated references compared with
  `expandRangeOrCell` and generated grids compared with filtering the full list.
- `tests/engine/test_hugeRangeReads.ts`: the smallest workbook from #676, and aggregates over huge
  areas on another sheet, past a spill, through a loop and over a stored error, each under a time bound.
- Differential: the engine before and after over generated workbooks (three sheets of the shared
  formula generator, a mixed generator, and one weighted toward aggregates over areas past the data),
  whole results compared.
