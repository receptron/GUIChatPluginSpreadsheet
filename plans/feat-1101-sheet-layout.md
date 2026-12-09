# Sheet layout from the workbook (#1101)

A sheet gains three optional fields beside `name` and `data`, which the tool writes, the saved workbook
keeps, the View honours, SUBTOTAL and AGGREGATE read, and Download to Excel writes:

- `columns`: a list of `{ "column": "C" | "C:E", "width": px, "hidden": true }`
- `rows`: a list of `{ "row": 5 | "5:9", "height": px, "hidden": true }`
- `freeze`: `{ "rows": n, "columns": m }`, the top rows and left columns that stay in view

A later entry wins over an earlier one for the part it sets, so `{"row": "2:9", "hidden": true}` then
`{"row": 5, "hidden": false}` hides 2–4 and 6–9. Widths and heights are pixels, as the card draws them.

## Pieces

- `src/core/axisSpans.ts` (pure): entries resolved into disjoint spans, later entries winning per part.
- `src/core/sheetLayout.ts` (pure): reads the three fields; an unreadable entry is left out and named in
  the tool's reply, the workbook never refused.
- `src/core/engineSheets.ts`: a stored sheet as the engine calculates it, with its hidden rows; every
  caller that built `{ name, data }` itself goes through it, so the card, the reply and the download
  calculate the same answers.
- `src/engine/hiddenRows.ts` (pure): whether a referenced cell's row is hidden on its sheet, read
  through `FunctionContext.isRowHidden`.
- SUBTOTAL 101–111 and AGGREGATE options 1, 3, 5 and 7 leave out the cells of hidden rows, as they
  already leave out nested totals; hidden columns are never left out (Excel's SUBTOTAL page). SUBTOTAL
  1–11 keep rows hidden by hand. The workbook stores no AutoFilter, so no row is hidden by a filter; the
  card's own filter changes only what shows.
- View: hidden rows join the filter's in what is drawn; hidden columns are taken out of the table; row
  heights go on their rows; stored widths are the table's widths from its first drawing (columns
  without one keep their measured width, and a drag still resizes); frozen rows and columns are pinned
  with sticky offsets measured after each drawing. The first row stays in view as it always has.
- Download: `!cols` (width, hidden) and `!rows` (height, hidden) through SheetJS, within the sheet's
  used range; the frozen pane written into each sheet's `sheetView`, which SheetJS does not write.

## Verification

- Generated: SUBTOTAL 101–111 over a column with random hidden rows equals SUBTOTAL 1–11 over the
  rows left (the same cells with the hidden ones cleared); AGGREGATE likewise per option; SUBTOTAL 1–11
  ignore hidden rows.
- Old vs new differential over generated workbooks without layout: every answer unchanged.
- Recorded Excel cases: the subtotal and aggregate goldens hide no row; they must still match as before.
- Export: written widths, heights, hidden flags and panes read back from the package.
- Browser: the demo with a layout sample, checked for hidden rows and columns, widths and frozen panes.
- Import: an opened .xlsx keeps its hidden rows and columns (`src/core/xlsxHiddenAxes.ts`, read with SheetJS `cellStyles`), so a downloaded workbook opens again with the same SUBTOTAL 101–111 answers; widths, heights and panes are not read back.
