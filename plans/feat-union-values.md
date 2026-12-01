# A union of references read as a value (#363, remainder)

## Problem

`(A1:A2,B1)` is parsed for AREAS only. `=SUM((A1:A2,B1))` is 0, `=INDEX((A1:A3,B1:B3),1,1,2)` answers the text `"1,10"`, and `=AREAS(INDEX(A1:B3,1,1))` is `#VALUE!`.

## Design

- `referenceAreas.ts`: `unionPieces(text)` gives the references a union names, flattened. `areaCount` is its length (same recursion as before).
- `unionArguments.ts` (pure): `spreadUnionArguments` rewrites a union given to a function that reads every argument as a list of values (an allow-list: SUM, COUNT, AVERAGE, MAX, …) as that function given each area: `SUM((A1:A2,B1))` → `SUM(A1:A2,B1)`. The evaluator runs it after OFFSET/INDIRECT are resolved. A formula without a bracket opening an argument is returned at once.
- INDEX: area_num (4th argument) picks the area, 1 when left out; below 1 is `#VALUE!` and past the last is `#REF!`.
- AREAS of one INDEX call is 1, or INDEX's error; `#VALUE!` for an INDEX of an array.

## Left out

Functions outside the allow-list still do not read a union: `ROWS((A1:A2,B1))` (Excel `#REF!`), `SUMPRODUCT` (Excel `#VALUE!`), LARGE/SMALL/RANK (Excel reads the union), and a union as a cell's whole value (Excel `#VALUE!`).

## Tests

`tests/engine/test_unionValues.ts`: the readings above, the rewrite leaving non-unions alone, and a generated check over random unions that a reader answers as over the areas and that area_num picks the area.
