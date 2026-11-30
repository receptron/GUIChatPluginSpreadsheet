# fix: an error given to a math function is its answer (#292)

## Problem

ROUND, ROUNDUP, ROUNDDOWN, FLOOR, CEILING, POWER, SQRT, MOD, INT, TRUNC, EXP (and LN, LOG, LOG10,
which answered `#NUM!` instead) read each argument with `toNumber(context.evaluateFormula(arg))`.
`toNumber` reads an error value through its text, so it was 0: `=SQRT(#VALUE!)` was 0, and an error
a nested call answered vanished (`=FIND(INT(FIND(0,"12")),C3)` was 3).

A sweep of every registered function with `#N/A` / `#DIV/0!` in each argument position found these
math functions. The other functions it listed take a range there (COUNTIF, SUMIF and the *IFS family,
COUNTBLANK, SORTBY), skip errors on purpose (NPV, #256), or answer correctly (SUBTOTAL 2 counts
nothing).

## Change

- `registry.ts`: `numberOrError(value)`, pure: an error stays an error, and anything else is read as
  `toNumber` reads it, so text, blanks and logical values read as before.
- `registry.ts`: `numberArgument(arg, context)` raises the first error, left to right
  (`=POWER(#N/A,1/0)` is `#N/A`).
- `functions/mathematical.ts` reads every argument of these functions through it, and so do the
  numeric arguments of VLOOKUP, HLOOKUP, MATCH, XLOOKUP, XMATCH (`lookup.ts`) and IRR's guess
  (`financial.ts`), which used the same `toNumber(context.evaluateFormula(...))` pattern (found in
  review). No `toNumber(context.evaluateFormula(` is left in `functions/`.

## Verification

- A differential of main against this branch over generated nested math formulas with written,
  computed and referenced errors: identical, except where a call or leaf inside the formula answers
  an error on main that main then swallowed.
- `tests/engine/test_numberErrors.ts`.
