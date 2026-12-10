# Edit op `fill` (#1483)

An agent can give a range one formula pattern in one edit, as Excel's Fill Down / Fill Right and Copy → Paste do:
`{"op": "fill", "from": "Data!D2", "range": "Data!D3:D1000"}`.

- `from` is a cell or a block; `range` is the area written. Each cell of `range` takes the `from` cell at the same
  place in the block repeated from `range`'s top-left corner (Excel's paste of a copied block over a larger
  selection), so `range` must be a whole number of `from` blocks across and down. A cell of `range` that is the
  very `from` cell it would copy is left as it is.
- A cell is copied as the View's fill copies it (`copiedCell`, `src/vue/cellBlocks.ts`): value, format and style;
  a formula's relative references moved by the distance, `$` parts kept. One rule: the op calls `copiedCell`.
- Copying an empty `from` cell blanks the target, as the View's fill does; an empty target stays as it is.
- Edits apply in order: `from` reads the workbook as the earlier edits left it. A fill conflicts with an earlier
  write or clear of the same cell, and is refused inside part of an array formula, as `setRows` is.
- At most `FILL_CELLS_LIMIT` cells per fill.

Files: `src/core/fillEdit.ts` (pure: the targets and the cell each gets), `src/core/workbookEdits.ts` (applies it
through the same conflict and array checks a block write takes), `src/core/editRequests.ts` (reads the op),
`src/core/definition.ts` (schema and the `edits` description; SYSTEM_PROMPT untouched).

Tests: `tests/core/test_fillEdit.ts` (rule, both directions, abnormal inputs), and a generated differential
against the View's fill (`fillLines` + `copyFillWrites` + `withCellsWritten`), seed printed, cell for cell.
