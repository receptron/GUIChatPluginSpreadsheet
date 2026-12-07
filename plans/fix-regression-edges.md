# fix: regression edges — COVARIANCE.P of one-value arguments, FREQUENCY error bins, MODE with text (#861, part of #680)

## Goal

Row 8 of the #680 ranked list ("Regression edges"). Rerun on current main, its cases fall into three engine defects and two groups that are Excel's floating-point noise.

## Rules (each a pure function)

1. **Covariance of a value written as an argument** (`regression.ts`, `covarianceSides`, given to `pairsFrom` as its side reader). An argument of COVARIANCE.P, COVARIANCE.S or COVAR that is neither a reference nor a call answering a table is read as the value it evaluates to. The engine used to read it as no value at all. The pairing rule is unchanged (`numericPairs`): the first error in either side is the answer, a number beside a number is a pair, and anything else drops the pair. So `COVAR(1,2)` is 0 and `COVAR(B1,2)` with B1 `a` is `#DIV/0!`. COVARIANCE.S of one pair stays `#DIV/0!`. A reference to one blank cell keeps its `#VALUE!` (`blankReferenceAnswer`, unchanged). The other paired functions keep the range reader: `STEYX(7,A1:A3)` is recorded as `#N/A`, and one pair has no spread for CORREL or SLOPE.
2. **FREQUENCY's bins** (`matrix-math.ts`, `frequencyOverBins`). An error in bins_array is left out of the bins, as text and logicals are. If every bin is an error, the answer is {0; count of the data}, which is Excel's recorded answer (`FREQUENCY({1,2,3},{#DIV/0!})`). Bins with no number and no error keep today's single count. An error in data_array is still the answer, and it is checked before the bins.
3. **MODE's text argument** (`statistical-math.ts`, `modeWrittenNumbers`). In MODE, MODE.SNGL and MODE.MULT, text written as an argument that reads as no number is left out (`MODE(1,2,"x")` is `#N/A`). Numeric text, logicals and errors are read as before. A range's text was already skipped.

## Recorded, not changed (not defects)

- **LINEST/LOGEST statistics of an exact fit.** Excel answers a huge F and a tiny nonzero ss_resid, which come from its own rounding. In exact arithmetic `LINEST({1;2;3;4;5},{1;2;3;4;5},TRUE,TRUE)` has ss_resid 0, which is the engine's answer. Excel's rule for a residual that is exactly 0 is recorded through the origin (`LINEST(…,FALSE,TRUE)`): se 0, r² 1, sey 0, F `#NUM!`, ss_resid 0. The engine already answers that, so neither path snaps a leftover to 0. For LOGEST the residuals are below what the doubles can resolve. The exact value of the rounded logarithms differs from both Excel and the engine.
- **STEYX of a near-exact fit** (`steyx_range_12`). Excel's #NUM! comes from Syy − Sxy²/Sxx going negative. The exact residual is positive, and the engine sums residuals to get close to it.

## Verification

- census2 over every golden that calls these functions, old main vs the branch: the cases that newly match, and no case that matched now failing.
- An old/new differential over generated inputs for COVARIANCE.P/S, COVAR, FREQUENCY, MODE, MODE.SNGL and MODE.MULT. The inputs include exact fits, near-exact fits, constant x, a single point, error and text cells, and typed values. Every changed answer must be explained by one of the three rules.
- The generator and the property become a permanent test, together with unit tests for the three pure rules.
