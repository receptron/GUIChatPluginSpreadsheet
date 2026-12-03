# References across several sheets (3-D references), #503

## Observed on main (ecfb901)

With sheets Jan, Feb, Mar holding numbers in A1:A2:

- `=SUM(Jan:Mar!A1)`, `=MAX(Jan:Mar!A1)` are `#ERROR!`.
- `=SUM('Sheet1:Sheet3'!A1:A2)` is 0; `=AVERAGE(sheet1:SHEET3!A1:A2)` and `=LARGE(Sheet1:Sheet3!A1:A2,2)` are `#N/A`.
- `=SUM(Sheet1:Sheet3!A1)` happens to answer the right sum only for some sheet names; `=SUM(Sheet1:Nope!A1)` is 0.

## Expected

Microsoft's page "Create a reference to the same cell range on multiple worksheets" lists the functions a 3-D
reference can be given to: SUM, AVERAGE, AVERAGEA, COUNT, COUNTA, HARMEAN, KURT, LARGE, MAX, MAXA, MEDIAN, MIN,
MINA, PERCENTILE(.EXC/.INC), PERCENTRANK(.EXC/.INC), QUARTILE(.EXC/.INC), PRODUCT, RANK(.EQ/.AVG), SKEW, SMALL,
STDEV.S, STDEV.P, STDEVA, STDEVPA, TRIMMEAN, VAR.S, VAR.P, VARA, VARPA. The sheets are the workbook's tabs from
the first named to the last, both included.

- Given as a whole argument to one of those functions, `First:Last!ref` reads `ref` on every sheet from First to
  Last, as the union of those areas.
- The page names no error. Inferred, not checked in Excel:
  - a sheet name at either end that names no sheet is `#REF!`;
  - a 3-D reference anywhere else (another function, an operator, alone) is `#VALUE!`, as a union is where nothing
    reads its areas;
  - the ends in reverse tab order read the same sheets;
  - STDEV, STDEVP, VAR and VARP, the older names of listed functions, accept it too.

## Design

- `src/engine/threeDReferences.ts` (pure): `withSheetSpansWritten(formula, sheetNames)` rewrites each 3-D
  reference outside string literals: in a listed function's whole argument, to the union of the area on each
  sheet (`('Jan'!A1,'Feb'!A1,'Mar'!A1)`); elsewhere `#VALUE!`; a missing end sheet `#REF!`.
  Forms: `Jan:Mar!ref`, `'Jan:Mar'!ref` (quoted as a whole, as Excel writes it), `'My Jan':'My Mar'!ref`,
  any case; ref a cell, a range, whole columns or rows. A first name that is itself a cell reference
  (`A1:Data!A2`) is not a sheet name, as Excel would need it quoted.
- A union is already read area by area by SUM, COUNT, AVERAGE and the like (#419). LARGE, SMALL, PERCENTILE,
  QUARTILE, PERCENTRANK, RANK and TRIMMEAN read one array argument, and a union there is `#VALUE!` on main;
  `collectNumbersOrError` reads a union argument's areas, so they read it too (Excel accepts a union there).
- Where it runs: where formula text enters a reader with the sheet names at hand — the calculator, before whole
  columns are bounded, so each sheet's column is bounded by its own extent, and `referencedAreas` (dependents,
  explanations, error origins), which takes the workbook's sheet names. Every part an explanation shows is
  calculated through the calculator, so `evaluateFormula` needs no copy of the rewrite.

## Verification

- Generated property: for generated workbooks and spans, a listed function over `First:Last!ref` equals the
  same function over the per-sheet areas written as separate arguments (or, for one-array functions, a union);
  `referencedAreas` lists the area on every sheet of the span.
- Differential main vs branch over generated formulas without 3-D references: no answer changes, apart from
  one-array functions given a union.
