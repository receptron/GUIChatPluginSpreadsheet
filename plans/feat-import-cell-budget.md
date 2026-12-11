# One measured cell budget for CSV and xlsx sheets (#1527)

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

- `MAX_IMPORTED_CELLS = 1_000_000` in `src/core/importCellBudget.ts`, used by CSV and xlsx (and so by .ods, whose file
  limit is the same million, decided earlier). It is about Excel's row count, a tenth of Google Sheets' cell limit, and
  the measured worst shape (one column of a million rows) stays within a couple of GB and seconds per call.
- Inline `sheets[].data` stays uncapped as before.
- Paste in the View keeps its own limit at the old value, so the View's behaviour does not change.
- The reply already says when a sheet was cut and at which limit; that wording is unchanged.
- `csvImportNote.ts` counts columns with a reduce instead of a spread.

## Tests

- A CSV taller than the spread limit loads whole through `sheetsFromCsv` and names its columns.
- The cut tests move with the constant (CSV, xlsx, the xlsx note), and the two limits are the one budget.
