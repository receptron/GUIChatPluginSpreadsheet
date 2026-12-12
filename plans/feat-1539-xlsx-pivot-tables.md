# Pivot tables both ways with Excel (#1539)

Part of #1522.

## Problem

The Download writes a sheet's `pivots` as plain values: the package has no `xl/pivotTables/` part, so
the pivot does not refresh in Excel. Opening an Excel file drops its pivot tables ("pivot tables" in
`xlsxDropped.ts`), though the plugin models pivots (`pivotSchema.ts`).

## Ground truth

- An Excel-saved pivot: `tests/core/fixtures/xlsx-layout/example.xlsx` (Excel for Mac, from IronCalc)
  holds a pivot on `Sheet4` at `A3` over table `Table1` (`Table!A1:D4`), three row fields and "Sum of
  Year". Opening it must give that pivot.
- The round trip: a downloaded workbook reopened gives back the same `pivots`, over generated pivots
  (rows, columns, values with each function Excel's pivot has, filters, `showAs`), seed printed.
- An outside reader of the written parts: LibreOffice (`soffice --convert-to xlsx`) rebuilds the
  pivot from the definition and writes its own; that file opened gives the same pivot. openpyxl
  3.1.5 (`uv run`) loads the download and reads the same row, column, data and page fields.
- ECMA-376 Part 1 §18.10 (pivotTableDefinition, pivotCacheDefinition).

## Design

- `src/core/xlsxPivotImport.ts` (pure): each worksheet's pivot table parts, through their cache
  definitions, as the sheet's `pivots`: the source (`worksheetSource` ref and sheet, or a table name
  resolved to its range), `at` (the location's top-left, above it the report filters and a blank row,
  as Excel and this engine draw them), the row and column fields, each data field with its function
  and Show Values As, and each page field with the items it keeps. The cells Excel saved in the
  pivot's area are cleared, so the pivot draws there. A pivot this workbook cannot hold (a
  calculated field, a grouped field, an external or consolidation source, a function or Show Values
  As with no counterpart, more than the limits) is left as Excel's saved values and named.
- `src/vue/xlsxPivotTables.ts` (pure, parts as text): each pivot the Download can describe to Excel
  is written as a pivot cache definition (its source and fields, the items of each axis and filter
  field) and a pivot table definition (location over the drawn area, row, column, page and data
  fields), with the workbook's `pivotCaches`, the relationships and content types. The cache is
  marked to refresh on load and holds no records, so Excel rebuilds it from the source. The drawn
  values stay in the cells for readers that do not refresh. MEDIAN (no pivot function in Excel) and
  date groups (a cache field group) are written as values only, as before.
- Bounds: the scans are the linear `elementsOf` walks; pivots, fields and items read are capped.

## Out of scope

- Date grouping in the file (`fieldGroup`), calculated fields and items, pivot styles and layout
  options (compact, outline, subtotals placement).
