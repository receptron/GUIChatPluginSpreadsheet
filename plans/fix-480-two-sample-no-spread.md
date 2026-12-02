# Fix #480: the two-sample property when a sample has no spread

## Problem

`a two-group ANOVA is the equal-variance t-test, and the two-sample tests do not care which sample is first` (`tests/engine/test_hypothesisTests.ts`) fails for some clock seeds (`HYPOTHESIS_SEED=778418`). The generator can draw a sample whose values are all equal. F.TEST then answers `#DIV/0!` both ways round, and the property compares two equal errors with `isClose`, which only accepts numbers. Its last check also requires every answer to be a probability.

## Which side is wrong

The engine. Microsoft's F.TEST page: "If the variance of array1 or array2 is zero, F.TEST returns the #DIV/0! error value." Measured on main:

- F.TEST: `#DIV/0!` when either sample has no spread.
- ANOVA.TEST and T.TEST type 2: `#DIV/0!` when both have no spread (the pooled variance is zero).
- MANNWHITNEY.TEST: `#DIV/0!` only when every value of both samples is the same.
- KS.TEST: always a probability.

So only the property changes.

## Change

- Compare two answers as equal when both are the same error, and as numbers otherwise.
- State, from the samples, which answers are `#DIV/0!` (the rules above), and require a probability for every other answer. No case is skipped.
- Draw a flat sample in a share of the generated cases, so the rule is exercised on every run rather than by chance.
- Pin seed 778418's samples, and samples that are flat and equal, as fixed tests.
