# feat: move edit op, references following (#1538)

Part of #1522.

## Problem

No edit moves a block of cells. Writing the values elsewhere and clearing the source loses every formula
that read the block: those formulas keep the old address and read the empty source.

## Ground truth

Excel's Cut and Paste; Google Sheets API `CutPasteRequest` ("Moves data from the source to the
destination"). After a move to cells nothing reads, every cell left in place calculates to what it did, and
each moved cell calculates at its new place to what it did at its old one.

## Design

- `{"op": "move", "range": "Data!A1:C9", "to": "Archive!E1"}`; `to` is the destination's top-left (one
  cell, or a range the block's size).
- Reference rule (`src/engine/cellMove.ts`, pure): a reference whose cells all lie in the block follows them,
  `$` or not, onto the destination's sheet; one whose cells all lie where the paste lands (and not in the
  block) becomes `#REF!`; any other keeps its address (partly in the block, whole rows or columns, 3-D).
- The rewrite reuses the engine's reference rewriter: `withReferencesMoved` in `referenceShift.ts` runs
  `withReferencesRewritten`, as the axis shift does, and the workbook-wide pass reuses `withFormulasRewritten`
  (cells and names) and `withRuleFormulasRewritten` (conditional formats, validation) as sheet renames do.
- A moved formula is read on its old sheet and written on its new one: references outside the block keep
  their cells, gaining the old sheet's name when it changes sheet.
- Cells (value, format, style) and notes move; the destination's own are replaced; the source is emptied.
- Refused, as sort is, when the block or the destination cuts a merged block, legacy array formula, table,
  data table, pivot, conditional format or validation range, or part of a spill (a spill wholly in the block
  moves; one wholly in the destination is replaced).
- An earlier write or clear of a cell the move takes or replaces is a conflict; the destination's cells count
  as written and the source as cleared, so later edits conflict with them as usual.
- Rule in `src/core/cellMoveEdit.ts` (pure); the op in `workbookEdits.ts`.

## Left out

Moving conditional formats, validation, merges, tables and pivots with the cells (refused instead), and
Excel's stretch of a range when only its corner cell is moved.
