# fix: an argument written empty in a required place, and in a number place (#1069)

Part of #645 and #680.

## Problem

`=POWER(2,)`, `=MOD(5,)`, `=AVERAGE.WEIGHTED(1,)` and `=COUNTIFS(A1:A2,3,B1:B2,)` answer `#ERROR!`; `=ATAN2(1,)`,
`=COMBIN(3,)`, `=NORMDIST(,1,1,TRUE)` answer `#VALUE!`. Excel reads an argument written empty as a blank: 0 in a
number place.

## Causes (two layers)

1. `handedArguments` (registry.ts) drops a last argument written empty, standing for an optional argument left out.
   It also drops one in a required place, leaving the call too short for its argument count.
2. Several shared number readers evaluate the empty text and read it as text. The registry's `numberArgument` and the
   annuity reader already read an empty argument as 0; the others do not.

## Rule

- `src/engine/requiredPlace.ts` (pure): the last place is required when leaving it out falls below `minArgs`, or
  breaks a group of places that come together. The group size is signature data on the definition (`groupSize`),
  set for the criteria-pair functions (SUMIFS, COUNTIFS, AVERAGEIFS, MAXIFS, MINIFS, COUNTUNIQUEIFS) and
  AVERAGE.WEIGHTED. A required last place keeps its empty argument, which the function then reads as it reads an
  empty argument in any other place.
- `src/engine/emptyArgumentNumber.ts` (pure): a number place reads an argument written empty as 0. The registry
  gains `numberArgumentAt`, which the scattered readers (`numberArg` in table-args, distribution-args, calendar,
  shape; `scalarArg`; ABS and SIGN; NPV's rate; AVERAGE.WEIGHTED's value) now share, and `numberArgument` uses the
  same rule. Empty text `""` is text and stays `#VALUE!`.

- MAKEARRAY reads an empty count as 1, as Excel recorded (`=MAKEARRAY(2,,LAMBDA(r,c,r))` is {1;2}; a blank cell there is
  `#VALUE!`): an entry in the existing per-place table `EMPTY_PLACE_READINGS`.
- LET keeps refusing an empty calculation (`=LET(x,,)`), now in its handler since the place is no longer dropped.

Optional places keep reading an empty argument as left out (`WORKDAY.INTL(d,10,,)`, recorded). ToolPak refusals
(`#N/A`) and `EMPTY_PLACE_READINGS` run first and are unchanged.

## Out of scope

- A call with the wrong number of places for its groups (`=SUMIFS(1,,1,1)`): an argument count Excel refuses at entry.
- A table or LAMBDA place written empty (`=MMULT(1,)`, `=BYROW(1,)`), and a reference place (`=RANK.EQ(,,)` is `#N/A`):
  no recorded answer, left as the function reads it.
- `=INDEX(MAKEARRAY({2,2},,LAMBDA(r,c,r)),2)`: an array count, which fails with the count written out too.

## Verification

- Tests for both pure rules, both directions, plus the recorded answers named above.
- Old/new differential over generated calls (every registered function, an empty in each place, several fillers):
  every changed answer was `#ERROR!` or `#VALUE!` and equals the call with 0 written in the empty place, or the
  function's own reading of an inner empty argument. Generator and property kept as a permanent test.
- Census of every recorded case that writes an empty argument, and of all goldens: none lost.
- Mutation check: invert each rule and see the tests fail.
