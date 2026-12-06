# fix: SUM, AVERAGE and AVERAGEA snap a final-step cancellation to 0 as Excel does

Issue #821 (part of #680).

## Rule (from Excel's recorded answers)

SUM adds its numbers left to right. Its final addition, the sum so far (left) plus the last number,
answers 0 when the result is smaller in magnitude than 8 ulps of the left operand; exactly 8 ulps is
kept. Every earlier addition is plain. Only numbers that are added take part: a blank or text cell a
range skips is no addend, a written FALSE is a 0 addend.

AVERAGE and AVERAGEA divide that sum by their count. SUBTOTAL (1, 9, 101, 109) and AGGREGATE (1, 9)
reach SUM and AVERAGE through the registry. SUMIF, SUMIFS, SUMPRODUCT, AVERAGEIF, AVERAGEIFS and
DAVERAGE never snap.

## Design

- `src/engine/cancellationSnap.ts` (pure): `snappedAddition(left, right)` and `snappedSum(values)`.
- `src/engine/functions/statistical.ts`: SUM through `snappedSum`.
- `src/engine/functions/statistical-math.ts`: an AVERAGE over the snapped sum (`computeSnappedAverage`),
  used by AVERAGE and AVERAGEA; `computeAverage` stays as it is for AVERAGEIFS and DAVERAGE.

## Left out

- The same threshold on a formula's outermost `+`/`-` (`=1E16+1.3-1E16`): an evaluator rule of its own.
- MEDIAN near the largest number: every recorded case already matches; the census mismatch is a setup
  text cell the harness writes as a number.

## Verification

- Census old vs new over the cancellation goldens and every golden calling SUM, AVERAGE, AVERAGEA,
  SUBTOTAL or AGGREGATE: newly matching cases, none lost.
- Differential over generated value lists mixing huge, tiny and cancelling values, through SUM,
  AVERAGE, AVERAGEA, SUBTOTAL, AGGREGATE and the aggregates that must not change: every changed answer
  is a final-step snap. The generator and the property stay as a permanent test.
