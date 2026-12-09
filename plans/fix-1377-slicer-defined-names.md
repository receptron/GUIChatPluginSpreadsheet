# fix: an opened file's slicer-cache defined names are not listed as dropped (#1377)

Part of #1114. Follows #1360 (slicer import) and #1372 (slicer export).

## Problem

Excel writes a workbook-scoped defined name per slicer cache, named as the cache (`Slicer_Product`, or
`スライサー_Product` in Japanese Excel), holding `#N/A`. Opening such a file reads the slicer (#1360), but the reply
still lists the cache's name under "The workbook's defined names are not kept". The name is Excel's handle for the
cache, not a user name; the slicer is kept, so the note misleads.

## Rule (pure, `src/core/slicerCacheNames.ts`)

- A cache is read when at least one slicer using it is read (`SlicerImportReport.read` now carries the cache).
- The defined names listed as not kept lose one entry per read cache whose name matches it, ignoring case as Excel
  does. One entry only: a sheet-scoped name spelled like the cache is a user's name and stays listed.
- A name whose cache was not read (a pivot or OLAP slicer, a missing table or column, a header off row 1, a
  column taken, a cache no slicer uses) stays listed.

## The download

The download already writes `<definedName name="…">#N/A</definedName>` per cache (#1372). Compare it with the
Excel-saved fixture: one such name per cache part, in the same form. Assert that in a test.

## Verification

- Unit tests of the rule both ways: matched names dropped once, case-insensitively; others kept; empty inputs;
  a cache read by two slicers; a sheet-scoped duplicate.
- Import tests: the fixture's note no longer names `スライサー_Product`; caches not read keep their names.
- Generated round trip (download, open): the names listed as not kept are exactly the workbook's defined names
  minus the caches written; downloading the reopened sheets writes the same cache names. Merged-block and
  left-out-slicer cases included.
- LibreOffice opens a download with slicers without errors. Desktop Excel not checked.
