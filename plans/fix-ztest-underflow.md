# Z.TEST over values whose variance underflows

## Problem

Z.TEST over tiny values that differ (`{1E-200,2E-200,3E-200}`) squares them below the smallest number. The sample variance is then 0 and the answer `#DIV/0!`, or subnormal and missing digits.

## Approach

`hypothesis-tests-math.ts`: when the sample variance is below the smallest normal number while the values differ, Z.TEST is calculated over its values and x divided by their largest magnitude. This is the rescaling #423 added for overflow, which is exact because Z.TEST does not change with scale. With sigma given, no variance is taken, so nothing changes. Values that are all equal stay `#DIV/0!`.

## Verification

- Old against new over generated ordinary Z.TEST calls: no answer changes.
- `tests/engine/test_distributionTails.ts`: the reported formulas, and the generated scale check extended to scales near the smallest number.
