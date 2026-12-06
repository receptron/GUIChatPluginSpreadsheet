# fix: an empty argument in a list of values is read as Excel reads it (#645, part)

## Problem

An argument written empty among an aggregate's values was skipped, and a last one dropped:
`=AVERAGE(3,4,,6,7)` answered 5 (Excel 4), `=MIN(3,4,,6,7)` 3 (Excel 0), `=COUNT(,)` 0 (Excel 2),
`=COUNTA(3,,4)` 2 (Excel 3), `=MODE(3,3,,6)` 3 (Excel `#VALUE!`), `=GEOMEAN(3,4,,6,7)` a number
(Excel `#NUM!`).

## Rule (data)

`src/engine/emptyListArgument.ts` says how a list function reads an empty argument:

- `zero` — a value 0 written there: AVERAGE(A), MIN(A), MAX(A), COUNT, COUNTA, MEDIAN, AVEDEV,
  DEVSQ, KURT, SKEW(.P), GEOMEAN, HARMEAN, the STDEV and VAR families;
- `valueError` — `#VALUE!` in its place: MODE, MODE.SNGL, MODE.MULT;
- `leftOut` — every other function, as before. PRODUCT is recorded as leaving it out
  (`=PRODUCT(3,4,,6,7)` is 504); SUM is unaffected either way.

`collectArgumentValues` reads an empty argument by the calling function's reading, COUNTA counts one
when it is a value, and `handedArguments` keeps a last empty argument for a function that reads it
as a value. SUBTOTAL and AGGREGATE drop empty references before handing them on, so they keep their
answers.

## Evidence

formulon mac-365 goldens `aggregate`, `count`, `stats`, `stat_legacy`, `argument_shapes_batch4/8`:
every empty-argument case of these functions matches after the change.

## Out of scope

- a built-in scalar argument written empty (`POWER(2,)`, `QUARTILE(x,)`, `DAYS(,5)`), another part of #645;
- the fallback path for a host without the blank-aware range read keeps skipping empty arguments.

## Verification

- `tests/engine/test_emptyListArgument.ts`: the table both ways, recorded answers, SUBTOTAL/AGGREGATE
  unchanged, and a generated property: a call holding an empty argument answers as the call holding
  its literal (0, `"a"` for MODE) or without it.
- Differential: old and new engines over generated calls of every list function with middle and
  trailing empty arguments, plus SUBTOTAL/AGGREGATE edge cases. Every changed answer equals the old
  engine's answer for the call with the empty replaced by its literal, and so does every unchanged
  call of a listed function; no unlisted function changed.
