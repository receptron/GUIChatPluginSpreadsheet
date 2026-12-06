# Implicit intersection `@` and SINGLE (#624)

## Rule

`@` before a range picks the one cell of it that lines up with the formula's cell: on the formula's
row when the range spans rows, in its column when it spans columns, the range's own row or column
when it is one wide. No such cell is `#VALUE!`. Whole columns and rows reach the sheet's edges, so
`@A:A` is always the cell on the formula's row (blank reads as 0). `@` before an array is its first
value; before a single value, that value. SINGLE is the function `@` stands for.

## Approach

- `src/engine/implicitIntersection.ts` (pure): `intersectionCell(area, cell)` is the rule;
  `withIntersectionsResolved(formula, cell)` rewrites the formula as written in its cell. Each `@` of a
  reference (sheet prefixes, `$`, whole columns and rows, in brackets or not), and each written
  `SINGLE(reference)`, is replaced by the cell it picks or `#VALUE!`. Each `@` of anything else (a call,
  a bracketed expression, a name) becomes `SINGLE(…)`; `@` of a number or literal is dropped.
  Literals and quoted sheet names are skipped.
- This runs before whole columns are bounded to the sheet's data, so `@A:A` below the data is still
  the blank cell on the formula's row, not `#VALUE!`.
- The calculator rewrites each formula with its own cell, both where it is calculated and where it is
  read for whether it may spill (`=@A1:A3` does not).
- SINGLE's handler meets a reference only through a call that names one (`@INDEX(A1:B5,0,2)`,
  `@IF(TRUE,A1:A5)`); it intersects that reference, and takes a table's first value otherwise.

## Verification

- formulon's oracle `implicit_intersection.golden.json` (every `@` and SINGLE case) in
  `tests/engine/test_implicitIntersection.ts`, with the pure rule checked over generated areas and cells.
- Formulas without `@` or SINGLE calculate as before: a differential run of the old engine
  (origin/main) beside the new one over generated three-sheet workbooks whose literals and sheet names
  hold `@`. Harvested: the generator (`tests/engine/formulaGenerator.ts`) and the property "a formula
  without one is left as written".
- The real app, driving a workbook that uses `@`.
