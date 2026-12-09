# fix: cut written values in edit-in-place and data-table notes (#1281)

Part of #680. Follows #1219 (`cutText` / `cutJson`) and #1287 (`listedFew`).

## Problem

Edit-in-place replies and errors, and the data-table problem note, quote written values whole:
a cell or range, a sheet name, the saved file's path, a `baseVersion`. One long value makes the reply as
long as itself.

## Rule

No new rule: every quoted value goes through `cutText`, every list through `listedFew`.

- `workbookEdits.ts`: written cells and ranges, sheet names (asked for, added, renamed, deleted).
- `editExecution.ts`: the path in each reply and error, and `baseVersion` in the stale-version reply.
- `dataTableProblems.ts`: the sheet name a data-table problem is placed on.
- `editProblems.ts`: each problem cut by `cutText(problem, EDIT_PROBLEM_CHARS)` instead of its own slice;
  the list through `listedFew`.
- `editNote.ts`: the list of changes through `listedFew`.

## Left out

- The title an edit names is echoed as given, as a create's reply does.

## Tests

`tests/core/test_quotedValues.ts`: an edit with a long value in each slot, and a data table on a
long-named sheet, give a bounded reply with a cut mark; they fail without the change.
`tests/core/test_editProblems.ts`: the cut keeps a character whole and says how much was cut.
