# feat: insert and delete rows and columns as edit ops (#1099)

Part of #1099 and #1114. The engine rule (#1162: `withAxisChange` in `src/core/axisEdit.ts`) already moves a sheet's cells
and rewrites every formula on every sheet, with merges, legacy array formulas, conditional formats, pivots and data tables
following. Nothing calls it yet: the in-place edit tool of #1128 has no op for it, and the View has no menu. This PR is the
tool part; the View's header menu is a separate PR (it can be reverted on its own).

## What is added

- `src/core/editRequests.ts`: ops `insertRows`, `deleteRows`, `insertColumns`, `deleteColumns`, each with a `range` written as
  Excel selects rows or columns (`Data!5:7`, `B:C`, `Data!4`), read by the existing `axisRangeOf` (`src/core/axisRange.ts`).
  Inserting at `5:7` puts three new rows there; deleting `5:7` removes those three.
- `src/core/workbookEdits.ts`: the op applied in order with the others through `withAxisChange`. The call's own bookkeeping
  follows the change, so a later edit is checked against where an earlier one's cells are now:
  - a cell an earlier edit wrote moves with the change (and the reply names it where it ended up);
  - a cleared area moves too: it shrinks when part of it is deleted, is gone when all of it is, and splits in two when rows
    or columns are inserted strictly inside it (the new cells were never cleared);
  - deleting a row or column holding a cell an earlier edit wrote is a conflict, as two edits writing one cell are;
  - deleting a sheet that an earlier edit inserted into or deleted from is a conflict, as after a rename.
- The pure part — where a tracked cell or cleared area goes — is in `src/core/axisEditTracking.ts`, over the engine's
  `shiftedSpan` (`src/engine/axisShift.ts`), so the call's bookkeeping and the references move by one rule.
- The change line of the reply: `inserted 3 rows at Data!5:7, rewriting N formula(s)`, counting formulas whose text changed,
  each compared with the same cell before the change.
- Tool schema (`src/core/definition.ts`, the `edits` parameter only) and README's op table. `SYSTEM_PROMPT` is frozen (#1274):
  the sentence it would gain is posted on #1274 instead.

## Decisions (recommended options, recorded on #680)

- Deleting cells an earlier edit of the same call cleared is not a conflict: the clear has nothing left to say about them.
- An insert or delete refused by the engine (grid edge, cutting a legacy array formula) refuses the call, as every other
  problem does.
- Stored ranges that open sibling PRs add (notes, data validation, tables, defined names, layout, filter views, protection)
  are not on main; each adjusts itself when it lands. Tables (#1176, PR #1169) and sheet layout (#1196, PR #1182) are owned
  by those PRs and not implemented here.

## Where other stored objects hook in

Every per-sheet list already moves in one place: `withAsidesShifted` in `src/core/axisEdit.ts`, which calls one pure
`shifted<List>(list, home, change)` per field (`shiftedConditionalFormats`, `shiftedPivots` from `src/core/pivotShift.ts`,
`shiftedDataTables`); the changed sheet's own geometry (`merges`, `arrayFormulas`) moves in `movedSheet`. A table's range
(#1176) adds a `shiftedTables` beside `shiftedPivots` in `withAsidesShifted`, built on `withReferencesShifted` for its A1
range; sheet layout (#1196) adds its widths, heights and hidden rows or columns to `movedSheet` (they belong to the changed
sheet only), spliced by the same `spliced` the cells use, and its frozen panes through `shiftedSpan`. Both then reach the
edit ops of this PR and the View with no further change, since both call `withAxisChange`. Pivots are not touched here:
they already follow through `shiftedPivots`.

## Proof

- Table cases for each op in both directions: rows and columns, insert and delete, other sheets' references, `#REF!`,
  an earlier write moving, an earlier write deleted (conflict), a later write onto a moved cell (conflict), clears moving,
  shrinking and splitting, grid edge, unknown sheet, unreadable range, deleting a restructured sheet.
- Generated: a call of writes, clears and axis ops gives the same workbook as applying its edits one call each, and is
  refused exactly when an independent model of where each cell went says two edits meet.
- Generated: inserting rows or columns and deleting the same ones in one call gives the workbook back.
- Mutation check: each rule inverted one at a time is killed by the tests.
