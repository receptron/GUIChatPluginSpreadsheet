# Paste cells, fill down / right and fill series in the View (#1104)

Part of #1114.

## What

- **Paste** (Ctrl/Cmd+V on the card, the cell editor open): the clipboard's tab-separated text is written as a block
  from the selection's top-left cell (the editing cell when nothing else is selected). Each field is read as a CSV
  field is read (`csvFieldValue`): a plain number, TRUE/FALSE, a formula starting with `=`, otherwise text (a date
  written as text stays text, which the engine reads as a date). An empty field empties its cell. The pasted cell keeps
  the format and style of the cell it replaces, as a text paste does in Excel. A block over the CSV cell limit is refused.
  Excel and Sheets put the same block on the clipboard as text, so reading the HTML table as well buys nothing here.
- **Fill down (Ctrl/Cmd+D) / fill right (Ctrl/Cmd+R)**: the selection's first row (column) is copied into the rest,
  formulas with their relative references moved by the distance, `$` parts kept, and a reference moved off the grid
  written `#REF!`. With a single cell, the cell above (left) is copied into it, as Excel does. Rows a filter hides are
  skipped, as Excel fills only the visible cells.
- **Fill series** (button on the selection's status line): along each column (or each row of a selection wider than it
  is tall), the leading filled cells are the seed and the rest of the line continues it: numbers by their linear
  best fit (one number counts on by 1), dates a month apart by months, ISO date text likewise; any other seed is repeated,
  formulas moved.

## How

- `src/engine/referenceRewrite.ts`: the token walk of `withReferencesShifted` lifted out (`withReferencesRewritten`), so
  the insert/delete shift and the copy shift share one walk, one end writer and one `#REF!` writer.
- `src/engine/referenceCopy.ts`: `copiedFormula(formula, rows, columns)`, pure.
- `src/vue/cellBlocks.ts`: writing cells into a sheet's data (growing it), the copy of a cell to another place.
- `src/vue/cellPaste.ts`, `src/vue/cellFill.ts`, `src/vue/fillSeries.ts`, `src/vue/fillShortcut.ts`: pure rules.
- `src/vue/useCellBlocks.ts`: writes a block through the same path a cell edit takes (`editableData` + `persistSheets`),
  as one write, so the undo of #1164 records it as one step.

## Verification

- Unit tests for each pure file, both directions (normal and malformed input).
- Differential: the old `withReferencesShifted` beside the new one over generated formulas.
- Copy then paste gives the same cells; fill down of `=A1*2` gives `=A2*2`, …
- Browser: paste a TSV block, Ctrl+D a formula, on the demo.
