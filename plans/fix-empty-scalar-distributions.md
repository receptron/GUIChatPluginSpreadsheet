# Empty scalar arguments of DATE, DAYS360 and the distribution functions (#1039)

Part of #680 and #645.

## Problem

IronCalc's Excel-saved workbooks record a scalar argument written empty in DATE, DAYS360, BINOM.DIST, BINOM.INV,
CONFIDENCE.NORM/T, EXPON.DIST, GAMMA.DIST/INV, LOGNORM.DIST/INV, NORM.DIST/INV, NORM.S.DIST, POISSON.DIST,
T.DIST.2T, T.INV.2T, T.INV and T.DIST.RT. Excel answers as if 0 were written in each empty number place and FALSE
in an empty cumulative flag. The engine answers `#VALUE!` (middle) or `#ERROR!` (trailing: the place is dropped
and the call has too few arguments).

## Approach

- The rule already exists as data: `EMPTY_PLACE_READINGS` in `src/engine/emptyArgumentRefusal.ts`, applied before
  `handedArguments` drops a trailing empty. Add the recorded functions' places, with a small helper building
  "n places read as 0, then a flag read as FALSE".
- DAYS360 gains its end-date place. Its method place has no recording and stays out.
- Functions with no recording stay out (#645: a blanket reading breaks recorded cases).

## Verification

- Recorded cases: a new fixture of the IronCalc cases, checked with `assertRecordedCase`.
- Census old vs new over all four targets: the IronCalc cases above newly match, none lost.
- Old/new differential over generated calls with empty places, for every function the table now lists: each
  changed answer equals the call with 0 / FALSE written in its empty places.
- The permanent generated test in `test_emptyScalarArgument.ts` covers the new functions (seed printed).
- Mutation check: drop each new entry and see a test fail.
