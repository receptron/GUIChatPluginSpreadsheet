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

Both are moved verbatim apart from the plumbing: `props.selectedResult` becomes a getter, the two places that
closed the cell editor when it was open call one `closeCellEditor` View passes in, and the bar's inputs bind
through `defineModel` to the same refs `useMiniEditor` returns.

The published API stays: `src/vue/index.ts` exports, View's `selectedResult` prop and `updateResult` emit.

Proof: identical `yarn test` / `yarn test:engine` pass counts before and after. A Playwright scenario drives
the demo (`yarn dev`) on the old and the new tree — cell editor, arrow keys, formulas, shift-selection and
copy, find, sort, filter, download, the JSON editor (valid and invalid), switching samples — and a scratch
host page providing a fake runtime for the file-backed paths the demo cannot reach (load, save, a change made
elsewhere, the held-change notice, both conflict choices, sheet tabs, external links). At each step it records
the card's DOM, input values, focus and the host's dispatch log, and the two runs are compared step by step,
along with screenshots and console logs. The scenario is checked to fail when the moved code is broken.

## Out of scope

No scoria config or baseline edits. No engine changes.
