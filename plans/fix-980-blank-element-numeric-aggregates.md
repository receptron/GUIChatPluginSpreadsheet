# fix: numeric aggregates skip a call's blank elements (#980)

Part of #680 (blank-element follow-ups: AVERAGE/MAX over a lone blank element read it as 0).

## Defect

The read of a call's table where a range is read (`calledRangeValues` in rangeReading.ts) evaluated the call
with its blank elements as 0. COUNT already skipped them (it reads keeping blanks), but AVERAGE, MAX, MIN,
PRODUCT, MEDIAN, the variance family, LARGE/SMALL/PERCENTILE/QUARTILE and the rest collecting numbers counted a
0: `AVERAGE(SORT(A1:A3))` with A2 empty was 1.333…, `MAX(EXPAND({-1;-2},3,1,))` 0, and a lone element picked
by INDEX (`AVERAGE(INDEX(EXPAND({1;2},3,1,),3))`) 0 where the blank cell's #DIV/0! is expected.

## Rule

Recorded on all targets: `COUNT(SORT(A1:A3))` is 2 with A2 empty, and `COUNT(TAKE(EXPAND({2;1},3,1,),3))` 2.
Excel documents that MAX, MIN and AVERAGE use only the numbers in an array. So a numeric aggregate skips a
blank element, as it skips a blank cell. COUNTA counts one (recorded `COUNTA(SORT(A1:A3))` is 3) and is
unchanged.

## Change

- `calledRangeCells.ts` (pure): a call's cells, its blank elements kept, as each read takes them: numbers only
  for the numeric read; every cell but the blank elements for the read skipping blanks (the aggregates' read);
  a blank element as 0 for every other read, as before.
- `calledRangeValues` evaluates the call keeping blanks and reads it through that rule.

Left as it was: the A functions (AVERAGEA, MAXA, …) and the raw/blank-keeping reads still read a blank element
as 0 over a call.

## Proof

- Census old vs new over all four targets.
- Old-vs-new differential over generated sheets × producers × the aggregates: every changed answer equals the
  same aggregate over a range holding the cells the producer's elements stand for.
- Permanent generated tests (`test_blankElementAggregate.ts`, `test_calledRangeCells.ts`, seeds printed).
- Mutation: the old reader fails the new aggregate tests.
