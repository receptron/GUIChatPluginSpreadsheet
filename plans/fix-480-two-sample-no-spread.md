# Fix #480: the two-sample property when a sample has no spread

## Problem

`a two-group ANOVA is the equal-variance t-test, and the two-sample tests do not care which sample is first` (`tests/engine/test_hypothesisTests.ts`) fails for some clock seeds (`HYPOTHESIS_SEED=778418`). The generator can draw a sample whose values are all equal. F.TEST then answers `#DIV/0!` both ways round, and the property compares two equal errors with `isClose`, which only accepts numbers. Its last check also requires every answer to be a probability.

## Which side is wrong

Both.

- **The property.** Microsoft's F.TEST page: "If the variance of array1 or array2 is zero, F.TEST returns the #DIV/0! error value." The seed in the issue (two values of 32.5) is that case, answered rightly; the property cannot compare two equal errors.
- **The engine.** A flat sample whose sum does not divide back exactly is not seen as flat: the mean of five 28.67s is a few units off in its last digit, so VAR.S is about 1.6E-29, F.TEST is a probability near 0 where it is `#DIV/0!`, and CORREL, SLOPE, SKEW and the like answer from rounding. The same sample of 7s, whose mean is exact, already answers rightly.

Measured on main with an exact flat sample: F.TEST is `#DIV/0!` when either sample is flat; ANOVA.TEST and T.TEST type 2 when both are; MANNWHITNEY.TEST when every value of both is the same; KS.TEST always answers.

## Change

- `src/engine/functions/sampleMean.ts` (new, pure): the mean of a sample whose values are all the same is that value (0 for -0); any other sample is summed and divided by the same expression as before. Every plain sample mean in the statistics code goes through it: `statistical-math.ts`, `analysis-math.ts`, `shape-math.ts`, `time-series-math.ts`, `outliers-math.ts`, `linest-math.ts`, `distribution-math.ts` (`summarize`), `hypothesis-tests-math.ts` (ANOVA), `forecast-ets-math.ts` and AVERAGEIF in `statistical.ts`. Means of weights and of day counts are not sample means and are left.
- The property compares two answers as equal when both are the same error, states from the samples which answers are `#DIV/0!` (the rules above) and requires a probability for every other answer. No case is skipped. A share of the generated samples are flat, so the rule is exercised on every run.
- Fixed tests: seed 778418's samples, five 28.67s, and flat samples apart and equal. `tests/engine/test_sampleMean.ts` covers the function itself.

## Verification

- A differential of main against the branch over generated formulas (means, variances, deviations, shape, regression, correlation, hypothesis and series functions, with flat and varied samples): every changed answer has a flat sample, and each moves from a rounding artefact to the flat sample's answer.
