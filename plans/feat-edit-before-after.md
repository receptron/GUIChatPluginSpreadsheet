# feat: edit replies give each moved result's value before and after (#1446)

Part of #1444.

## Problem

An edit reply lists the formula cells that read the changed cells with their recalculated values
only (`src/core/editNote.ts`, `movedLine`). An agent cannot say what its edit did without having
kept the old values, and a result that did not move reads the same as one that did.

## Rule

For each dependent the walk finds (`dependentsOf`, unchanged), compare its value in the workbook as
it was before the edits with its value after:

- error transitions first: "became an error", "no longer an error";
- then numbers with a relative change, largest |relative change| first;
- then other changes (a number from 0, text, logicals, one error to another, a spill whose size or
  other values changed, a cell with no formula before);
- then the dependents whose value stayed the same, marked "unchanged".

The list keeps the existing cap (`DEPENDENTS_LISTED`); the header counts how many changed and how
many stayed the same. Numbers carry the difference and, when the value before is not 0, the
relative change.

## Where a dependent was before the edit

Edits may rename, add or delete sheets and insert or delete rows and columns. `applyWorkbookEdits`
records, for each sheet of the result, the index of the sheet it was before (none for an added
sheet) and the row and column changes made to it in order. A pure function unwinds those changes to
find a cell's place before the edit (none for a cell in inserted rows or columns).

## Files

- `src/core/editOrigins.ts` (pure): a sheet's origin and the place of a cell before the edit.
- `src/core/valueChange.ts` (pure): how a before/after pair changed, the reply's order, and its text.
- `src/core/movedResults.ts`: reads both calculated workbooks and builds the moved line.
- `src/core/workbookEdits.ts`: the result carries the sheets before and each sheet's origin.
- `src/core/workbookCells.ts`: the calculated workbook keeps each sheet's spill areas.
- `src/core/editNote.ts`, `src/core/editExecution.ts`: calculate the before workbook with its own functions.

## Verification

- Unit tests for both pure files, normal and abnormal inputs.
- Property: unwinding the recorded axis changes inverts `movedPlace` for generated changes.
- Generated edits on generated linear models: every listed before/after pair equals the two
  calculations, and no unchanged cell is listed as changed (seed printed, env var to rerun).
- Old vs new reply over generated workbooks and bundled samples: only the moved line differs.

## Not in scope

Results moved by an edit that writes no cell (a deleted sheet, deleted rows) are not dependents of a
written cell; the reply already counts the formulas such a change rewrote.
