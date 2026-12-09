# Opening an .xlsx: read sheet protection back (#1290)

Part of #680. Follow-up from #1178 (#1106).

## Problem

Opening an .xlsx drops `<sheetProtection>`: `xlsxDropped.ts` lists "sheet protection" as not kept, and no sheet
gets a `protection`. A protected workbook downloaded from here loses its protection when opened again.

## Approach

- `src/core/xlsxUnlockedRanges.ts` (pure): which cells are unlocked, as Excel decides a cell's format — the cell's
  own `s` when it is written, else a custom-formatted row's `s`, else its column's `style`, else format 0 — written
  as A1 ranges. Rows that hold no written cell and no row format behave alike, so the sheet is walked as bands of
  rows, each a list of unlocked column runs; equal neighbouring bands merge into one rectangle. Everything is
  clipped to the loaded grid (the data's rows, and any written cell's row and column below or beside it), because
  the protection model reads ranges against the sheet's rows. Capped; past the cap the rest stay locked.
- `src/core/xlsxProtectionImport.ts` (pure, the package's parts in): finds each worksheet's `<sheetProtection>`,
  reads `styles.xml`'s `cellXfs` for `<protection locked="0"/>`, and writes `protection`: `true`, or `{ unlocked,
  allow }`. `allow` takes the actions the model has (`insertRows="0"` etc., and `pivotTables` since #1291). A password cannot be kept: the
  sheet opens protected without one. Options with no counterpart here (formatting, sorting, filters, hyperlinks,
  selection limits) are named in the reply.
- `xlsxImport.ts` runs it after the data tables; `xlsxDropped.ts` no longer lists sheet protection.

## Decisions

- Fail toward locked: a cell or row whose `r` does not read, or the cap, leaves cells locked; a cell or row
  without `r` takes the place after the last one, as Excel reads it. A written cell without `s` has format 0
  (ECMA-376's default), whatever its row or column style.
- A format's own protection counts only with `applyProtection` on; otherwise its cell style's does.
- A sheet that is not protected keeps no `protection`, even when some cells are formatted unlocked (that format
  only matters once the sheet is protected, and this workbook keeps no cell formats).

## Tests

- `tests/core/test_xlsxUnlockedRanges.ts`: layers both ways, and a seeded comparison against a cell-by-cell model.
- `tests/core/test_xlsxProtectionImport.ts`: hand-written markup (password, options, allow, unprotected), and a round
  trip: a protected workbook downloaded and opened again has the same locked cells and allowed actions.
