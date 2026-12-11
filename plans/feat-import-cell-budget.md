# One measured import budget for CSV and xlsx sheets (#1527)

Part of #1522.

## Problem

`MAX_CSV_CELLS` and `MAX_XLSX_CELLS` cut a loaded sheet far below what the engine and the tool path handle: an
ordinary export of tens of thousands of rows loads only its leading part, and a GROUPBY over it summarises a fraction
of the data.

## Measured on the real load path (probes in the session scratchpad; the machine was under heavy load)

- `pluginCore.execute` with `csv: {file}`: create, a one-cell edit, the saved file and peak RSS, at growing cell
  counts, with many columns and with one. Cost follows rows more than cells: one tall column costs far more memory
  and time than the same cells spread over many columns.
- The same with `xlsx: {file}` (compressed, as Excel saves): the xlsx file-size limit already stops a workbook near
  the new cell limit.
- The View: the table HTML it builds (`shownWorksheet` + `sheet_to_html` + headings) and the time Chromium takes to
  parse and lay it out. Both grow linearly with cells; Chromium dropped the page for the tallest one-column sheet.
- A tall CSV threw `Maximum call stack size exceeded` in `csvImportNote.ts` (`Math.max(0, ...rows)`), hidden until
  now by the cap.

## Decision

- `IMPORT_LIMITS` in `src/core/importCellBudget.ts`: a cell limit (`MAX_IMPORTED_CELLS`) and a row limit
  (`MAX_IMPORTED_ROWS`) per sheet, shared by CSV and xlsx (and so .ods). The cell limit matches the .ods file limit
  decided earlier; the row limit is lower, as cost follows rows, and also bounds a workbook with one far-away cell.
- Every shape loads at least as many rows as under the old cell limit.
- Inline `sheets[].data` stays uncapped as before.
- Paste in the View keeps its own limit at the old value, so the View's behaviour does not change.
- The reply names both limits when a sheet was cut, as do the tool's descriptions of `csv` and `xlsx`.
- `csvImportNote.ts` counts columns with a reduce instead of a spread.

## Tests

- A CSV taller than the spread limit loads whole through `sheetsFromCsv` and names its columns.
- The cut tests move with the limits (CSV by cells and by rows, xlsx by cells and by rows, the notes), and
  `keptRowCount` / `importLimitsText` are covered on their own.
