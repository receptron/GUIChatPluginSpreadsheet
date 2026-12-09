# Undo and redo of layout edits (part of #1196)

## Problem

The card's undo history holds cell edits only (`cellChanges.ts`). Recording an edit that changed anything else clears it, so a
saved column width (#1301) was left out of the history: undoing it was impossible, and recording it would have thrown away the
cell edits still to undo.

## Rule

- An edit is the cells it changed or, when nothing but the sheets' layout fields (`columns`, `rows`, `freeze`) changed, those
  fields (`layoutChanges.ts`, pure). `editBetween` tries cells first, so every edit recorded before is recorded the same way.
- A layout step writes each field back to its other side, the way a cell step writes cells, and refuses (clearing the history)
  when a field no longer holds what the edit left there or its sheet has been protected since, as a cell step refuses a locked
  cell. A field the sheet did not have is written back as absent.
- A dragged width and a double-click back to the content's width are recorded this way; undo then takes the width back and
  the card redraws the column from the stored layout.

## Tests

- `tests/vue/test_layoutChanges.ts`: which fields an edit changed, refusals for any other change, writing both sides, a field
  absent before, refusal when the field moved on or the sheet is protected; a generated round trip (seed printed).
- `tests/vue/useEditHistory.test.ts`: a cell edit, then a width save, undone in turn and redone, through the file-backed card.
