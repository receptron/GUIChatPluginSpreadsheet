# Clip array-formula ranges, data tables and row layout at a cut sheet's loaded rows (#1562)

Part of #1522.

## Problem

An opened .xlsx sheet past the import limit (`src/core/importCellBudget.ts`) loads only its leading rows. Three things read from the file are not cut with it:

- an array formula's range (`arrayFormulas`);
- a data table's range (`dataTables`);
- the row layout (`rows`: heights and hidden rows).

Reproduced on main: a cut sheet with an array formula anchored on its last loaded row, reaching three rows further, recalculates to more rows than the cut kept. The engine spills into rows the cut left out. A data table crossing the cut and a hidden row past it are kept the same way.

## Decision

- **Clip** a range reaching past the last loaded row to that row:
  - an array formula keeps answering the rows loaded;
  - a data table keeps its formula row and the result rows loaded.
- **Drop** what lies wholly past the cut, including a data table left with no result row. The reply already says the sheet was cut to its first rows, so this is not named again.
- **Drop** a row entry past the cut, and cut a span of rows crossing it at the last loaded row.
- Merged cells keep their current rule (a merge starting in the loaded rows is kept whole); a test on main pins it, and a merge does not grow the sheet.

## Design

- `src/core/loadedRowsClip.ts`, pure:
  - `clippedRange(range, loadedRows, leastRows)` cuts an A1 range.
  - `withinLoadedRows(sheet, loadedRows)` applies the cut to one sheet's `arrayFormulas`, `dataTables` and `rows`.
  - `withinLoadedRowsOf(sheets, reportSheets)` applies it to the sheets the import report says were cut.
- `openedWorkbook` (`src/core/xlsxImport.ts`) applies it to the sheets it returns.

## Tests

- Unit tests in both directions: a range inside, at and past the cut; a range wholly past it; a data table left without a result row; row entries and spans; malformed entries left as they are; a sheet not cut left alone.
- A property test over generated ranges and cuts, with a printed seed and `LOADED_ROWS_SEED` to rerun it. Every range kept ends at or above the cut, keeps its top-left corner and its columns, and a range inside the cut is unchanged.
- End to end: a generated .xlsx whose array formula crosses the cut opens with the range clipped, and recalculates to no more rows than were loaded.
