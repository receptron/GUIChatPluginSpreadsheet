# feat: explain why a cell has its value (#413)

## Goal

`presentSpreadsheet` takes an optional `explain` list of cells. For each one, the reply says the cell's value and formula, what its formula reads, and the values of its formula's parts. With that, an agent can find out why a cell is an error or holds an unexpected number without the user opening the sheet.

## Design

- `src/core/formulaParts.ts` (pure, text only) decides which parts of a formula to evaluate:
  - the calls written at its top level;
  - for a formula that is one call, that call's arguments that are calculations: not a literal, not a sole reference, not an array constant;
  - never the whole formula, and never a part inside a LET or LAMBDA, since its names are not defined outside.
- `src/core/explainCells.ts` builds the text:
  - It calculates the workbook once, as `calculationErrors` does, and reads the cell's value and the values of the cells it reads from that calculation (`referencedAreas` from errorOrigins.ts, with whole columns and rows clipped to the data).
  - It evaluates the parts in one more calculation of the cell's sheet, with the cell's formula replaced by an internal call that records each argument's value. Each part is therefore evaluated where the cell is: `ROW()` and whole references read as they do there.
- `src/core/plugin.ts`: `workbookNotes` appends the explanations; `definition.ts` documents `explain`.
- Every limit is a named constant: cells explained, parts and references per cell, values shown per range, quote length.

## Tests

- `tests/core/test_formulaParts.ts`: which parts are chosen, across call shapes, literals, references, LET and LAMBDA, strings that look like calls, and empty formulas.
- `tests/core/test_explainCells.ts`:
  - values, reads and parts for numbers, text (quoted, so spaces show), booleans, blanks, errors, ranges, whole columns, other sheets, tables and spills;
  - cells that are not formulas, cells that do not exist, malformed cell names, and the limits;
  - a generated property: a part that is the whole of a one-part formula `=F(x)+0` has the value the plain `=F(x)` cell has;
  - the explained workbook calculates as before: the same values with and without `explain`.
