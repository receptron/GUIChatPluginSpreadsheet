# feat: edit a saved workbook in place (#1079)

Every `presentSpreadsheet` call sends the whole workbook and, with `files.artifacts`, writes a new file. An agent fixing one formula resends every cell. This adds an edit form of the same tool call.

## The call

`presentSpreadsheet` with `path` (the `artifacts/spreadsheets/….json` a create reply named) and `edits` instead of `sheets`; `baseVersion` optional. `explain`, `dependents`, `goalSeek` and `profile` work as in a create, on the edited workbook. Giving both `sheets` and `path`, or `path` without `edits`, is refused.

Operations, applied in order (a later edit sees the earlier ones):

| op            | fields                   | effect                                                                                                                                                                                     |
| ------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `set`         | `cell`, `v?`, `f?`, `s?` | writes one cell; an omitted `v`, `f` or `s` (style, added on main by #1087) keeps the cell's own; clear blanks all three                                                                   |
| `setRows`     | `cell`, `rows`           | writes a block whose top-left is `cell`; a `null` entry leaves that cell as it is (as Google's `values.update` does)                                                                       |
| `clear`       | `range`                  | blanks the cells of the range, value and format                                                                                                                                            |
| `appendRows`  | `sheet`, `rows`          | writes rows from column A, below the last row holding a value                                                                                                                              |
| `addSheet`    | `name`, `rows?`          | adds a sheet at the end                                                                                                                                                                    |
| `renameSheet` | `sheet`, `name`          | renames a sheet and rewrites every formula that names it, cells' and conditional formats' (main's #1105 rule, shared with the tab bar) (`Old!A1`, `'Old'!A1`, `Old:Mar!A1`), as Excel does |
| `deleteSheet` | `sheet`                  | deletes a sheet; references to it become `#REF!` and its functions move to the sheet before it (main's #1105 rule, shared with the tab bar)                                                |

A cell without a sheet name is on the first sheet, as in `explain`.

## Validation (all or nothing)

Nothing is written when any edit cannot be applied; the error lists every problem:

- a sheet that does not exist (at that point of the order), a cell or range that is not one or lies past Excel's grid;
- a blank name, or a name another sheet already has (ignoring case); deleting the last sheet;
- **conflicting edits**: two edits writing the same cell, a cell written and also cleared, or a sheet written to, cleared or renamed and also deleted in the same call. Writing the same cell twice is almost always a mistake, and an order-dependent result is what an agent cannot see. Two overlapping clears are allowed (clearing twice is the same as once). Sheets are tracked by identity, so a write through the old name and one through the new name of a renamed sheet still conflict;
- the edited workbook then goes through the same `validateSheets` a create does, and the same `withWorkbookMerges` (#1102): a value written into a merged block's covered cell is dropped and named in the reply.

## Version check

Edits run under the same per-file lock as the View's `saveSpreadsheet`, so an edit and a save cannot interleave. With `baseVersion`, an edit on a file that changed since is refused, and the reply carries the current version (no card). Without it, the edits apply to the file as it is now; since they name cells, a user's edit to other cells survives. Create and edit replies name the file's version.

## Reply

What changed (cells written, ranges cleared, sheets added / renamed with the count of formulas rewritten / deleted), then the recalculated value of the written cells (at most `EDITED_CELLS_LISTED`) and of the formula cells that read them, directly or through others (the `dependents` walk started from every written and cleared cell, at most `DEPENDENTS_LISTED` listed of `DEPENDENTS_TRACED` traced), then the same notes as a create (errors, sheet names, text numbers, explain, dependents, goal seeks, profile). `data.sheets` is the path, so the card shows the edited file and Views already following the file update through the host's file-change notice.

## Code

- `src/core/editRequests.ts` — reads `edits` from `unknown` into typed edits, one problem line per unreadable entry (pure).
- `src/core/workbookEdits.ts` — `applyWorkbookEdits(sheets, edits)`: the edited sheets and what changed, or the problems (pure, no I/O).
- `src/core/editNote.ts` — the reply's account of the change and the recalculated values.
- `src/core/editExecution.ts` — lock, version check, read, apply, validate, write.
- `src/core/editProblems.ts` — the problems a refusal names, bounded in number and length, the rest counted (pure).
- `dependentCells.ts` — the walk takes several starting cells.
- `definition.ts` — `path`, `baseVersion`, `edits`; `sheets` no longer required. `SYSTEM_PROMPT` tells the model to prefer edits over resending.

## Tests

- `tests/core/test_workbookEdits.ts`: every op both ways — missing sheet, out-of-grid cells, conflicting edits, formulas reading edited cells, empty edit list, malformed entries.
- `tests/core/test_editExecution.ts`: write, conflict with `baseVersion` refused with the current version, nothing written on a problem, the lock shared with saves.
- Property (printed seed, `WORKBOOK_EDITS_SEED`): random workbooks and random edit lists; applying the edits and recalculating equals building the edited workbook from scratch through an independent model (cells keyed by sheet identity, formulas rendered with the sheet's current name), on the stored cells and on every calculated value.

## Out of scope

Inserting and deleting rows and columns with references adjusted is #1099 (its engine rule landed on main; the ops join this tool in a follow-up). Defined names (#1080) naming a renamed sheet are not rewritten here, nor is a pivot's source (#1194, a gap in the shared rule the tab bar has too). Renaming and deleting go through `core/sheetEdit.ts` (#1105), so the edit tool and the tab bar change a workbook the same way, sheet-name rules included.
