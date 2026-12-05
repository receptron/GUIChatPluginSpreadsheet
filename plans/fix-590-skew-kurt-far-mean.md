# Fix #590: SKEW, SKEW.P and KURT lose digits far from 0

## Problem

The deviations these functions raise to the third and fourth power were taken from `sampleMean`, a
mean summed and divided once. For values far from 0 that mean is off by its rounding, every
deviation carries the same bias, and the odd and fourth powers carry it at first order: at a mean
1E9 times the spread, SKEW is off in the seventh digit.

## Change

- `src/engine/functions/centredDeviations.ts` (new, pure): `deviationsFromMean(values)` takes the
  deviations from `sampleMean`, then takes out their own mean (a corrected two-pass mean), so they
  are centred at 0 to working precision. Values that are all the same stay exactly 0.
- `standardizedPowerSum` (SKEW, KURT) in `shape-math.ts` and `populationSkewness` (SKEW.P) in
  `descriptive-math.ts` take their deviations from it.
- Other users of `sampleMean` (VAR, STDEV, DEVSQ, …) are not changed: a biased mean enters them
  squared, and the hunt behind #568 measured them exact far beyond these.

## Verification

- Main's two files run beside the new ones over generated samples (offsets 0 to 1E12, spreads 1E-8
  to 1E8, uniform, skewed and few-valued), each answer compared with exact arithmetic (python3
  `fractions.Fraction` for the moments, `decimal` for the roots): the new answers are never worse
  than main's beyond ordinary rounding, and where main lost digits they are exact to rounding.
- Tests: `tests/engine/test_centredDeviations.ts` (the rule, both ways) and in `test_shape.ts` the
  issue's sample at 1E9 against exact values and a generated property that SKEW, SKEW.P and KURT of
  whole numbers do not move when shifted to 1E6, 1E9 or 1E12.
