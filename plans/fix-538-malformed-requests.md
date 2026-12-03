# fix: a malformed explain, dependents or goalSeek request is answered, and a place outside Excel's sheet is not a cell (#538)

## Problem

`presentSpreadsheet` read `explain`, `dependents` and `goalSeek` leniently: a value that is not a list, or an entry of the wrong shape, was dropped without a word. An agent reads that silence as "nothing to report". `A0`, `XFE1` and `A1048577` were explained as blank cells and listed as read by nothing.

## Change

- `src/core/askedRequests.ts` (new, pure): reads each of the three fields into the requests it can run plus one line per part it cannot read. The line says which field and entry it is, what was there, and what shape was expected. `undefined` and `null` ask for nothing.
- `src/core/workbookCells.ts`: `locateCell` answers that a place outside Excel's rows and columns is not a cell. Explain, dependents and goal seek all go through it.
- `src/core/goalSeekCells.ts`: the "outside the sheet" refusal for the changing cell can no longer be reached, so it is removed. Its tests now expect the `locateCell` sentence.
- `src/core/plugin.ts`: the lines go into the reply ahead of the answers to the requests.

## Tests

- `tests/core/test_askedRequests.ts`: every shape of each field, both well-formed and malformed (string, object, number, null entry, missing field, non-finite value, numeric text, extra keys), plus the cap on listed lines.
- `tests/core/test_explainCells.ts` and `test_dependentCells.ts`: `A0`, `XFE1`, `A1048577`, and the last cell `XFD1048576`, which is still a cell.
- `tests/core/test_execute.ts`: the reply through `pluginCore.execute`.
