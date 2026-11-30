# fix: an argument written empty at the end of a call (#263)

## Problem

`parseFunctionArgs("1,2,")` dropped the trailing empty argument, so every function read it as left
out: `=VLOOKUP(x,r,2,)` (Excel's exact-match idiom) was an approximate match, `=MATCH(x,r,)` too,
`=DB(1000,100,10,1,)` took month 12, and `=ROUND(1.5,)`, `=IF(FALSE,1,)`, `=IFERROR(1/0,)` were
`#ERROR!`.

## Change

- `expressionText.ts`: `parseFunctionArgs` keeps a trailing empty argument; only empty brackets
  give none.
- `registry.ts`
  - `readsTrailingEmpty` on a function definition, and `handedArguments`, which drops a last empty
    argument for every function without the flag. So a function hears it only where Excel's reading
    is settled: VLOOKUP, HLOOKUP, MATCH (exact), DB, DDB (0), ROUND, ROUNDUP, ROUNDDOWN (0 digits),
    IF, IFERROR, IFNA, IFS, CHOOSE, SWITCH.
  - `answerArgument`: an argument a function answers with is 0 when written empty, at the end or in
    the middle. IF, IFERROR, IFNA, IFS, CHOOSE and SWITCH use it.
- Every other function answers exactly as on main.

## Why the allow-list

A first version handed the empty argument to every function and patched each handler that misread
it. Each review round found another function (BETA bounds, XMATCH modes, PROB, HSTACK, LOG,
SUBSTITUTE), because each handler reads an empty argument its own way, and Excel's reading is not
documented for most of them. The allow-list keeps the change to what is settled. A central "empty
argument" value that every reader understands would make the rest possible later.

## Verification

- A generated sweep over every registered function (numeric, range and text arguments from the
  minimum count, each with a trailing empty argument) against main: only the flagged functions
  change.
- `tests/engine/test_emptyArguments.ts`.

## Out of scope

IF with two arguments (`=IF(c,"x")`, `#ERROR!` today) is its own PR.
