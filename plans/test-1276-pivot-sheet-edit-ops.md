# A pivot's cross-sheet source through the sheet edit ops (#1276)

A sheet rename or delete moves a pivot's `source` when it names another sheet (#1195). That is tested through
`sheetEdit.ts` (the tab bar's path) but not through the agent's `renameSheet` / `deleteSheet` edit ops
(`applyWorkbookEdits`). The ops call the same `sheetEdit.ts` functions today; a test keeps them doing so.

## Test

In `tests/core/test_workbookEdits.ts`, a workbook with `Data` and a `Report` sheet holding a pivot whose
source is `Data!A1:B3`:

- `renameSheet` Data to `Raw`: the source becomes `Raw!A1:B3`; to `Raw data`: `'Raw data'!A1:B3`.
- `deleteSheet` Data: the pivot is kept, its source `#REF!`, as the tab bar leaves it (the reply then
  names it as unreadable).
- Every other key of the pivot entry is kept in each case.

No source change. Verified by making the ops skip the pivot rewrite and seeing the test fail.
