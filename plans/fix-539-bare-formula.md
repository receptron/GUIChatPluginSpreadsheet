# fix: a cell written as a bare value calculates as the { v } cell (#539)

## Problem

A stored workbook may write a cell as a bare value (`"=A1+1"`, `5`, `"2025-01-03"`). The core's readers (`explain`, the error note) took a bare `"=…"` as a formula, but the engine only calculated `{ v }` cells. So a bare formula showed its own text, and `explain` called that text a formula's value. Bare date text stayed text where `{ v }` date text became a date.

## Rule

Before calculation, every bare value is read as `{ v: value }`. A `null` gap and cell objects are kept as they are.

## Change

- `src/engine/bareCells.ts` (new, pure): `bareCellAsObject(cell)`.
- `src/engine/sheetPreparation.ts`: `preprocessDates` reads each cell through it, in the pass it already makes over every cell of every sheet before calculation. This is the one path every calculation (the View, the reply, explain) takes.

## Tests

`tests/engine/test_bareCells.ts`:
- the helper, both ways;
- named cases (formula, error, date, percent, table, cross-sheet);
- a generated property: a workbook with bare cells calculates exactly as with `{ v }` cells;
- the tool reply is the same for both forms.

## Left out

The mini editor still opens a bare cell as text. It saves `"=…"` as a formula either way.
