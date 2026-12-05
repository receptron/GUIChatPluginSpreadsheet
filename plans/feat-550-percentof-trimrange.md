# PERCENTOF and TRIMRANGE (#550, part of #548)

## PERCENTOF

`PERCENTOF(data_subset, data_all)` is SUM(subset)/SUM(all), each argument read as SUM reads it, the first error left to right the answer, #DIV/0! when all adds up to 0.

- `src/engine/functions/percent-of-math.ts` (pure): `percentOf(subset, all)`.
- `src/engine/functions/percent-of.ts`: the handler, through `collectNumbersOrError`.

GROUPBY and PIVOTBY giving a two-parameter function (the group's values and all values) is left for its own issue: it is a change to how they call a function, and PIVOTBY's relative_to.

## TRIMRANGE

`TRIMRANGE(range, [trim_rows], [trim_cols])` answers a reference, as Excel's recorded answers show (`COUNTA(TRIMRANGE(A1:A3))` with A2 empty is 2, `COUNTA(SORT(...))` 3). So it joins OFFSET and INDIRECT as a call replaced by the reference it names before the formula is evaluated (`referenceCalls.ts`), and every reader of a reference call's name learns it: `rangeArguments.ts` (its range argument, and the calls that may name a reference), `blankChoice.ts`, `chosenArgument.ts` (LET and choosing calls), `reference-calls.ts` (registration).

- `src/engine/trimRange.ts` (pure): `trimModeOf` and `trimmedBounds(bounds, isFilled, rowMode, colMode)`.
- A cell is empty as the calculator's `isCellEmpty` tells it: a formula cell never is. Handlers now get `isCellEmpty` in their context, so a TRIMRANGE reached through LET reads blanks the same way.
- An argument naming no reference is an array (Microsoft: "the range (or array) to be trimmed"; IronCalc reads one too). The call is then left to the handler, which answers the array as it is: an array holds no empty value to trim. The handler follows its range through IF, CHOOSE, LET and INDEX first.

## Ground truth

formulon's oracle (Excel 365 for Mac) and IronCalc's `TRIMRANGE.xlsx`, cited in the tests.

## Left out

- The trim-reference operators (`A1:.A10`, `A1.:A10`, `A1.:.A10`).
- SORT and other array functions read a blank of a range as 0, where Excel keeps it blank (`=SORT(A1:A3)` with A2 empty), a reading that is not TRIMRANGE's.
