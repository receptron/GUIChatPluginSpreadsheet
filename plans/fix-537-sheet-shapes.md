# fix: a tool call's sheets are taken only in shapes the View can show (#537)

## Problem

`validateSheets` checked only that each sheet had a name and a non-empty `data`. A row that is `null` or text crashed the call with a TypeError. A `null` first row, text `data` or a flat list made "Created spreadsheet" over an empty sheet. The View reads a workbook with `isSheet` and shows nothing for these shapes, so the reply and the card disagreed.

## Rule

A tool call's sheet is taken when `isSheet` accepts it, its name is not empty, and it has a row. Otherwise the call is refused, and the message names each sheet and the first row or cell that is wrong.

## Change

- `src/core/sheetProblems.ts` (new, pure): `sheetProblem(sheet, position)` gives the first problem as text, or null.
- `src/core/plugin.ts`: `validateSheets` refuses with every sheet's problem.
- `src/core/sheetGuards.ts`: exports `isStorableCell`, so the cell rule has one source.

## Tests

`tests/core/test_sheetProblems.ts`:
- each shape from the issue, both ways;
- a generated property: `sheetProblem` passes exactly what `isSheet` passes, given a name and a row;
- the tool call refuses with the sheet and row named.

## Left out

`normalizeData`'s reshaping of a flat list of cells stays in the engine. The tool call now refuses that shape, as the View already did.
