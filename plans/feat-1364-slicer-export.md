# feat: the Excel download writes table slicers (#1364)

Part of #1114. Follows #1360, which reads an Excel table's slicers when a file is opened.

## Goal

A sheet's `slicers` survive the Excel download. A slicer whose column lies in a table the download writes on the
same sheet, with that table's header on row 1, is written as Excel writes a table slicer. Any other slicer is left
out of the file and named in the reply.

## Which slicers are written (pure rule, `src/core/slicerExport.ts`)

- A slicer is written when one of its sheet's tables covers its column and has its header on row 1. Row 1 is a
  view's header row, and the import reads only such tables (`xlsxSlicerImport.ts`).
- A slicer is left out when no such table holds its column, or when its title holds characters an Excel part
  cannot hold as written (control characters, `_xHHHH_`).
- The download decides with the tables it writes as table parts. The reply decides with the workbook's usable
  tables, and names each slicer left out.

## The parts (`src/vue/xlsxSlicers.ts`), shaped like Excel's (`tests/core/fixtures/xlsx-filters/table_slicer.xlsx`)

- `xl/slicerCaches/slicerCacheN.xml`: `slicerCacheDefinition` with `x15:tableSlicerCache tableId column`.
- `xl/slicers/slicerN.xml`: one per sheet, one `<slicer>` per slicer, with `caption` = the title.
- `xl/drawings/drawingN.xml`: a `twoCellAnchor` per slicer, `sle:slicer` in an `mc:AlternateContent`.
- The worksheet: `<drawing r:id>`, and an `<extLst>` entry with `x14:slicerList`. Relationships to the drawing and
  slicer parts.
- The workbook: a `#N/A` defined name per cache, as Excel writes one, and an `<extLst>` entry with
  `x15:slicerCaches`. Relationships to the caches.
- Content types for each new part.

## Untitled slicers

A slicer here may have no title. It is written without a `caption`. The import then reads the title from the
`caption` alone, so the slicer reopens untitled. Excel always writes a caption, so files Excel saved still open
titled.

## Verification

- Round trip over generated workbooks: download, then open, gives the same `slicers` as those the rule writes.
- Structural comparison of the written parts with the Excel-saved fixture's parts.
- LibreOffice opens a downloaded file without errors. Desktop Excel is not checked.
