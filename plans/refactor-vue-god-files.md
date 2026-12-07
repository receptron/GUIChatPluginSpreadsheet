# Split the src/vue files over scoria's 500-line limit (#951)

scoria's `god-file` rule flags `src/vue/excelFunctionNames.ts` and `src/vue/View.vue`. Both splits are
behaviour-preserving and land as one PR each.

## excelFunctionNames.ts

A data table: every function both this engine and Excel 365 have, and which of them Excel saves with a
prefix. Every name in it is saved either bare, as `_xlfn.NAME`, or as `_xlfn._xlws.NAME`, so:

- `excelBareFunctionNames.ts` holds the names saved bare.
- `excelFunctionNames.ts` keeps the prefixed and worksheet-only lists and builds `EXCEL_FUNCTION_NAMES` as
  the union of the three, sorted the way the old literal was.

Proof: a script imports the old module (from `origin/main`) and the new one and compares every export,
including the iteration order of each set. A permanent test pins the partition (the three lists are
disjoint and their union is `EXCEL_FUNCTION_NAMES`).

## View.vue

- `useSheetFile.ts`: the workbook's load, its save to a file-backed path, following the file for outside
  changes, and the save-conflict choice. View passes in what it owns (the active sheet, closing the cell
  editor, emitting `updateResult`).
- `CellEditorBar.vue`: the bottom cell editor (type radio, value/formula/format inputs, Update, close).
- Smaller pieces where needed to land well under the limit.

The published API stays: `src/vue/index.ts` exports, View's `selectedResult` prop and `updateResult` emit.

Proof: identical `yarn test` / `yarn test:engine` pass counts before and after; the demo (`yarn dev`) driven
in a browser on the old and the new tree with screenshots and console logs, exercising editing (cell
editor and JSON editor), selection and copy, formulas, find, sort, filter, column resize and download.

## Out of scope

No scoria config or baseline edits. No engine changes.
