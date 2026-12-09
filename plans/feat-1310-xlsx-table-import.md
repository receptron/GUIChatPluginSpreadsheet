# Opening an .xlsx reads its tables back (#1310)

Part of #680; the last part of #1090 (after #1168, which writes tables).

## What changes

- `src/core/xlsxTableImport.ts` (pure): each worksheet's table parts, found through the sheet's relationships
  (type `…/relationships/table`), read as `{ name (displayName), range (ref), totalsRow (totalsRowCount > 0),
  header (headerRowCount ≠ 0), columns (tableColumn names, `_xHHHH_` decoded) }`.
- Which tables are kept: a table with a header row that the engine accepts (`tableSetOf`: name, range, no overlap)
  and whose header cells, as opened here, give the column names the file lists. Any other is reported as not kept
  with its reason, and the formulas reading it stay the values Excel saved.
- `importedFormula` takes the kept tables and the formula's cell: a structured reference to a kept table is kept,
  in Excel's stored spelling (the engine reads it). A legacy formula (no dynamic-array flag) is checked for
  Excel 365's `@` on its A1 form; when it needs one, the A1 form with the `@` is kept instead.
- `openedWorkbook`: when the file has table parts, the sheets are read once to see the header cells, then read
  again with the kept tables, and each sheet gets its `tables`.
- Reply: the tables read are listed; refused ones are listed with their reason. "Excel tables" leaves the
  "Not kept from the file" list.

## Verification

- Round trip: download (#1168) → open → the same tables and formulas, same values.
- IronCalc's Excel-written `tables.xlsx`: every structured formula kept, and its recalculated value equals the
  value Excel cached.
- A file openpyxl writes (no cached values, no dynamic-array flag): tables and formulas kept; values against
  LibreOffice's recalculation.
