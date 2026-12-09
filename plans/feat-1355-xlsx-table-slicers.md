# Opening an .xlsx reads an Excel table's slicers (#1355)

Part of #1108 (its last open item: slicers bound to Excel tables).

## Problem

Opening an .xlsx drops every slicer: the sheet opens with no `slicers`, and the reply lists "slicers" as not kept.
A sheet here holds column slicers (`slicers: [{ column, title }]`), and an Excel table slicer names one column of one
table, so a table slicer has a direct counterpart.

## How Excel stores a table slicer

- The worksheet's relationships list a slicer part (`…/2007/relationships/slicer`); each `<slicer>` in it has a
  `cache` name and a `caption`.
- The workbook's relationships list slicer cache parts (`…/2007/relationships/slicerCache`); a
  `<slicerCacheDefinition name>` holding `<x15:tableSlicerCache tableId column>` names a table by its `id` and a
  column of it by its `tableColumn id`. A cache without one belongs to a pivot table (or an OLAP source).
- The slicer's selection is the table's own filter, which #1336 already reads as the sheet's active view.

## Rule

- A table slicer opens as a slicer of the sheet holding the table, on the sheet column of that table column, titled
  with its caption (else its name).
- It is read only when the table's header row is row 1, the header of a view, as the table-filter import requires.
- Not read, and named in the reply: a slicer of a pivot table or another non-table source (OLAP), a slicer whose cache, table or column the file does
  not hold, a table whose header is not on row 1, and a second slicer on a column that has one.
- The reply's "Not kept from the file" names slicers only when the file holds slicer parts and no slicer was found
  through its sheets; otherwise the slicer sentences say what was read and what was not.

## Code

- `src/core/xlsxSlicerImport.ts` (pure over `partText`): the reader and `withImportedSlicers`.
- `src/core/xlsxSlicerNote.ts` (pure): the reply's sentences, and the dropped-features list after the import.
- `src/core/xlsxImport.ts`: runs it after the AutoFilter import.
- README: the import section names table slicers.

## Tests

- Hand-built packages: a table slicer read (caption, name fallback, a table not starting at column A, a column id
  that is not its position), and each problem; several sheets and caches; malformed parts read as missing.
- The Excel-saved `table_slicer.xlsx` (Formulon, Apache-2.0, NOTICE extended) opens with its slicer and no
  "slicers" in the not-kept list.
