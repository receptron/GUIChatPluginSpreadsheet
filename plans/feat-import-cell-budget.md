# One measured import budget for CSV and xlsx sheets (#1527)

Part of #1522.

## Problem

`MAX_CSV_CELLS` and `MAX_XLSX_CELLS` cut a loaded sheet at a tenth of what the engine and the tool path handle: a
60 000-row × 10-column export loads its first 10 000 rows, and a GROUPBY over it summarises a sixth of the data.

## Measured on the real load path (probes in the session scratchpad; the machine was under heavy load)

- `pluginCore.execute` with `csv: {file}`: create, a one-cell edit, the saved file and peak RSS, at growing cell
  counts, ten columns and one column. Cost follows rows more than cells: one column of a million rows costs about
  twice the memory of a million cells in ten columns.
- The same with `xlsx: {file}` (compressed, as Excel saves): the 16 MB file limit already stops a workbook near a
  million cells.
- The View: the table HTML it builds (`shownWorksheet` + `sheet_to_html` + headings) and the time Chromium takes to
  parse and lay it out. Both grow linearly with cells; an inline sheet of the same size costs the same today.
- A CSV of more than about 125 000 rows threw `Maximum call stack size exceeded` in `csvImportNote.ts`
  (`Math.max(0, ...rows)`), hidden until now by the cap.

## Decision

- `IMPORT_LIMITS` in `src/core/importCellBudget.ts`: at most `MAX_IMPORTED_CELLS` (1,000,000) cells and
  `MAX_IMPORTED_ROWS` (250,000) rows per sheet, for CSV and xlsx (and so .ods, whose file limit is the same million,
  decided earlier). Rows are bounded apart because cost follows rows: Chromium dropped the page laying out the View's
  table for a million one-cell rows, and a workbook with one far-away cell (`A1048576`) would otherwise load a
  million empty rows. A million cells is about Excel's row count and a tenth of Google Sheets' cell limit.
- Every shape loads at least as many rows as before (the old limit kept at most 100,000 one-cell rows).
- Inline `sheets[].data` stays uncapped as before.
- Paste in the View keeps its own limit at the old value, so the View's behaviour does not change.
- The reply names both limits when a sheet was cut ("a sheet takes at most 1,000,000 cells and 250,000 rows"), as do
  the tool's descriptions of `csv` and `xlsx`.
- `csvImportNote.ts` counts columns with a reduce instead of a spread.

## Tests

- A CSV taller than the spread limit loads whole through `sheetsFromCsv` and names its columns.
- The cut tests move with the limits (CSV by cells and by rows, xlsx by cells and by rows, the notes), and
  `keptRowCount` / `importLimitsText` are covered on their own.
