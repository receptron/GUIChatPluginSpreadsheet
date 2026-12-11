# feat: setSheet edit op for a saved sheet's objects, and unknown edit fields refused (#1524)

Part of #1522.

## Problem

The edit ops change cells and sheets only. A sheet's names, tables, conditional formats, validations,
notes, layout, merges, protection, pivots and filter views can be written only when a workbook is
created, and the system prompt tells the agent never to resend the whole workbook. Worse, a field an op
does not read is dropped without a word: `{"op": "set", …, "conditionalFormats": […]}` answers "Edited
spreadsheet" and the file keeps no rule; `{"op": "fill", …, "values": true}` fills formulas.

## Ground truth

Google Sheets API `batchUpdate` (`addNamedRange`, `addConditionalFormatRule`, `setDataValidation`,
`updateSheetProperties`, `mergeCells`, `addProtectedRange`): a saved spreadsheet's objects change one
request at a time. The result must equal the same workbook created whole (deep-equal on the stored JSON).

## Design

- New op `{"op": "setSheet", "sheet": "Data", <field>: value | null, …}` over the sheet-level fields a
  create takes: `names`, `tables`, `conditionalFormats`, `validations`, `notes`, `columns`, `rows`,
  `freeze`, `merges`, `protection`, `pivots`, `filterViews`, `activeFilterView`, `slicers`. A field given
  replaces the saved one whole; `null` removes it; a field left out is kept — as `settings` works with
  `path`. The value is stored as given, so the file equals a create of the same sheet, and the reply
  carries the same notes a create gives about an entry it cannot read.
- The rule lives in `src/core/sheetObjectEdit.ts` (pure): the field list, reading the change from an
  entry, applying it to a sheet, and the reply's phrase.
- In one call, a field set twice on the same sheet is refused as a conflict, and a setSheet followed by a
  deleteSheet of that sheet is refused as the other sheet changes are. Later axis edits move the new
  objects as they move saved ones.
- Unknown fields: every op, every sort level of `by`, and every cell object of `rows` is checked against
  the fields it reads (`src/core/knownFields.ts`, pure). One it does not read refuses the call with a line
  naming the field and the fields the op reads; a sheet-object field on another op points at setSheet.
- Left out of setSheet: `functions` (code the workbook runs), `iterativeCalculation` and `settings`
  (workbook-wide; `settings` already has its own argument), `arrayFormulas` and `dataTables` (tied to the
  cells they fill), `scenarios`. They are refused as unknown fields.

## Verification

- Pure tests for both new files, normal and abnormal inputs.
- Through `executeSpreadsheetEdit` (pluginCore.execute): each field set on a saved workbook deep-equals
  the stored JSON of the same workbook created whole; null removes; refusals write nothing.
- Generated property: random setSheet changes applied in sequence equal one create with the final fields.
