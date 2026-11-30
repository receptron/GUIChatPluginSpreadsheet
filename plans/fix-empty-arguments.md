# fix: an argument written empty (#263)

## Problem

`parseFunctionArgs("1,2,")` dropped the trailing empty argument, so it read as left out:
`=VLOOKUP(x,r,2,)` (Excel's exact-match idiom) was an approximate match, `=MATCH(x,r,)` likewise,
`=DB(1000,100,10,1,)` took month 12, and `=ROUND(1.5,)`, `=IF(FALSE,1,)`, `=IFERROR(1/0,)` were
`#ERROR!`.

## Change

- `expressionText.ts`: a trailing empty argument is kept; only empty brackets give no argument.
- `registry.ts`
  - `answerArgument`: an argument a function answers with is 0 when written empty. IF, IFERROR,
    IFNA, IFS, CHOOSE and SWITCH use it.
  - `isGiven`: an empty optional argument takes the default, used where the trailing empty argument
    would otherwise turn a value into `#VALUE!`: RANK / RANK.AVG / RANK.EQ order, INDEX column,
    YEARFRAC basis, WORKDAY / NETWORKDAYS (.INTL) holidays, WEEKDAY / WEEKNUM type, SUMIF / AVERAGEIF
    sum range, XLOOKUP's optional arguments, Z.TEST sigma, PERCENTRANK significance, XIRR guess.

## Verification

- A sweep over every registered function's examples, old against new: unchanged without a trailing
  comma. With one added, each change was classified by hand (see the PR).
- `tests/engine/test_emptyArguments.ts`.

## Out of scope

IF with two arguments (`=IF(c,"x")`, `#ERROR!` today) is its own PR.
