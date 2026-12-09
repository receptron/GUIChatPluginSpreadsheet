# Effect sizes and bootstrap confidence intervals (#1240)

Three functions Excel and Google Sheets do not have (checked against both official lists), to say
how large a difference is next to its p value:

- `COHEN.D(range1, range2, [paired])`
- `HEDGES.G(range1, range2, [paired])`
- `BOOTSTRAP.CI(range, statistic, [confidence], [resamples], [seed], [method])`

## Effect sizes: pingouin's `compute_effsize`

- Independent (paired FALSE, the default): d = (x̄ − ȳ) / s_p, with the pooled
  s_p = √(((n₁ − 1)s₁² + (n₂ − 1)s₂²) / (n₁ + n₂ − 2)) and s² the sample variance (ddof 1).
- Paired TRUE: the rows where both cells hold a number, as T.TEST's paired type pairs them, and
  pingouin's paired d = (x̄ − ȳ) / √((s₁² + s₂²) / 2) (d_av; not d_z, the mean difference over the
  difference's SD).
- Hedges' g = d · (1 − 3 / (4(n₁ + n₂) − 9)), pingouin's `convert_effsize` correction (Hedges and
  Olkin's approximation of the gamma-function factor), with n₁ and n₂ the counts used.

Read as T.TEST reads its ranges: blanks and text skipped, the first error cell the answer. A group of
fewer than two numbers, or no spread to divide by, is `#DIV/0!` (T.TEST's answer there; numpy gives
NaN). The reference is numpy over the formula as pingouin documents it (pingouin is not installed
here; the formula is in its documentation and source).

## Bootstrap: scipy.stats.bootstrap

- statistic: a function name such as AVERAGE or MEDIAN, or a LAMBDA of one parameter, read as ROLLING
  reads its function (`aggregatorFor`); it is called with each resample as a column.
- confidence: 0.95 when left out (scipy's `confidence_level`); strictly between 0 and 1, `#NUM!`
  otherwise.
- resamples: 9999 when left out (scipy's `n_resamples`); a whole number from 1 up to a cap
  (`MAX_RESAMPLES`) that keeps a LAMBDA statistic's calculation bounded; outside `#NUM!`.
- seed: the resamples are drawn from the engine's Mulberry32 stream (`uniformStream` in
  random-math.ts) seeded with it, index = ⌊u·n⌋, resample after resample. Left out it is 0, so the
  answer is the same wherever the formula is and however often it is calculated (recommended option;
  not the cell's RAND stream, which would move with the formula). A whole number from 0 to 2³² − 1,
  `#NUM!` otherwise.
- method: `"BCa"` (scipy's default), `"percentile"` or `"basic"`; another word `#VALUE!`.
  - percentile: the α/2 and 1 − α/2 points of the bootstrap distribution, linear between order
    statistics as numpy's percentile (PERCENTILE.INC's rule).
  - basic: 2θ̂ minus the percentile interval, reversed.
  - BCa: Efron and Tibshirani 14.3 and 15.4, as scipy's `_bca_interval`: z₀ from the share of the
    distribution below θ̂ (ties counted half), the acceleration from the jackknife, then the
    percentile interval at the adjusted points.
- Spills one row: lower, upper.

A statistic that answers an error for the data or a resample answers that error; text or a
logical value is `#VALUE!`, and an array `#CALC!`, as ROLLING's function answers it. Fewer than two numbers is `#DIV/0!` (scipy refuses a sample of one). A BCa point that is
not a number (every resample alike) is `#NUM!` (scipy answers NaN with a warning).

## Verification

- `tests/tools/generate_effect_size_reference.py` writes `tests/engine/fixtures/effect-size-reference.json`:
  - d and g from numpy over generated samples (ties, unequal sizes, paired rows with blanks);
  - bootstrap intervals with the resample indices drawn by a Python copy of Mulberry32, the
    distribution computed with numpy, and the interval from scipy's own `_bca_interval` and numpy's
    percentile, so the interval rule is scipy's and the draws are the engine's;
  - a loose check that `scipy.stats.bootstrap` itself (its own random draws, many resamples) lands
    near the engine's interval for the mean;
  - data where a resample's mean sits within rounding of the estimate are left out of the fixture:
    BCa counts which side of the estimate each resample falls, and numpy's pairwise sum can put it
    on the other side from exact arithmetic (the engine's AVERAGE agreed with exact arithmetic on
    the case found).
- `tests/engine/test_effectSizes.ts`: the fixture, the argument rules both ways, determinism
  (same seed same answer, another seed another), and generated samples (printed seed) against
  properties: d turns sign with the groups swapped and is unchanged by shifting and scaling both
  groups together (its sign follows the scale's), g is d times the correction, a higher confidence
  widens the percentile interval, and the basic interval mirrors it about the estimate.
- Docs: README Statistical list and a paragraph. SYSTEM_PROMPT is left to #1274 (feature PRs no longer edit it); the sentence is proposed there.
