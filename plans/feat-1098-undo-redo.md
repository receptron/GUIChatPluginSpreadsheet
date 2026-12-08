# feat: undo and redo cell edits in the View (#1098)

Part of #680 (View row).

## Problem

A person can edit cells on the card (cell editor, JSON editor) and the edit is saved to the workbook file, but nothing takes it back. A trial edit ("what if this input were 10?") overwrites the agent's value in the saved file, and the next agent turn reads it as data.

## Change

- `src/vue/cellChanges.ts` (new, pure):
  - `cellChanges(before, after)` lists the cells an edit changed, each with its old and new stored cell. It answers null when the workbook's shape changed (sheets, names, functions, row count or row length), since a list of cells cannot take that back.
  - `withCellChanges(sheets, changes, side)` writes each cell's `before` (undo) or `after` (redo). It answers null when a cell no longer holds the other side, so a step never writes over a change it did not make.
- `src/vue/editHistory.ts` (new, pure): the undo and redo stacks. A new edit empties the redo stack. The oldest edits are dropped past a named limit.
- `src/vue/historyShortcut.ts` (new, pure): Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo. Alt combinations are left alone.
- `src/vue/useEditHistory.ts` (new): records each cell editor save and each JSON editor apply, and steps back and forward. Each step is saved through `persistSheets`, so it goes to the host as `saveSpreadsheet` with `baseVersion` and a conflict shows the existing choice.
- `src/vue/useSheetFile.ts`: an `onFileReplaced` callback runs when the file's sheets replace what is shown (an agent's write applied, or "Use file version" picked).
- `src/vue/View.vue`:
  - Undo and redo buttons beside find, disabled when there is nothing to step.
  - The shortcuts on the card's root, which takes focus on a click inside the card. A text field keeps its own undo, and a second card on the page does not react.
  - The history is cleared when another result or file is shown, but not when the host echoes the View's own inline update back.
  - After a step, an open cell editor shows the cell again; a step on another sheet switches to that sheet.
- `src/lang/*`: `undo` and `redo` labels.

## Decisions (recommended option taken, recorded on #680)

- A JSON editor apply that changes the workbook's shape cannot be undone, and clears the history rather than leaving steps that would no longer fit.
- A step reads the sheets as the editors hold them, like the cell editor's save, so steps taken quickly in a row see each other before the host answers.

## Scope left out

- A history list (Excel's dropdown); the buttons and shortcuts step one edit at a time.
- Undo across a reload of the card; the history is in memory.

## Tests

- `tests/vue/test_cellChanges.ts`, `tests/vue/test_editHistory.ts`, `tests/vue/test_historyShortcut.ts`: exhaustive cases both ways, and a generated property (random edit sequences: undo all returns the first workbook, redo all the last).
- `tests/vue/useEditHistory.test.ts`: the composable with `useSheetFile` and a fake host. Edit, undo: the saved file holds the original value; redo; an agent write clears the history; an undo refused by a newer file shows the conflict.
- Browser check on the demo: edit, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, the buttons.
