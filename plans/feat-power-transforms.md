# feat: WINSORIZE, BOXCOX and YEOJOHNSON (#1457)

## Goal

Two cleaning transforms used before a regression or a comparison, as scipy 1.18.1 computes them:

- `WINSORIZE(data, lower, [upper])` = `scipy.stats.mstats.winsorize(a, limits=(lower, upper))`:
  values below the lower fraction and above the upper fraction replaced by the nearest value kept,
  spilled laid out as data. upper left out is lower, as scipy reads one float limit.
- `BOXCOX(data, [lambda], [part])` = `scipy.stats.boxcox(x, lmbda)` and
  `YEOJOHNSON(data, [lambda], [part])` = `scipy.stats.yeojohnson(x, lmbda)`: the power transforms,
  lambda by maximum likelihood when left out. part "values" (the default) spills the transformed
  values laid out as data; "lambda" answers the lambda used (the one found, or the one given).

## Rules

- data is a series, as ZSCORE and the time-series functions read it: one row or one column, a blank
  or text that is not a number `#VALUE!`, an error the answer.
- winsorize: n values, order by value; the floor(lower·n) smallest set to the value at that rank, then
  the n − floor(upper·n) … largest set to the largest kept (scipy's order of the two steps, so limits
  summing past 1 give scipy's answer). lower and upper must be in [0, 1], and lower below 1 (scipy
  raises an IndexError at 1); else `#NUM!`.
- Box-Cox at lambda: scipy's special.boxcox, `log x` when |λ| < 1e-19, else `expm1(λ·log x)/λ`; a
  value it gives as NaN or infinite (x negative, or 0 at λ ≤ 0) is `#NUM!` in its cell.
- Yeo-Johnson at lambda: scipy's `_yeojohnson_transform` (log1p/expm1 branches, the eps tests on λ
  and 2 − λ).
- Lambda by maximum likelihood: the log-likelihoods are scipy's `boxcox_llf` and `yeojohnson_llf`
  (variance through logs when every value has one sign, as scipy's `_log_var`). scipy maximises with
  Brent's method (Box-Cox bracketed from (−2, 2); Yeo-Johnson by fminbound over bounds set by the
  floating range) to about 1.5e-8; the engine brackets the same way and narrows by golden section to
  1e-12, so its lambda is the one with the higher likelihood. Box-Cox needs every value above 0
  (`#NUM!`) and two different values (`#DIV/0!`, scipy: "Data must not be constant"); Yeo-Johnson of
  all zeros is lambda 1, as scipy, and other constant data `#DIV/0!`.

## Files

- `src/engine/functions/power-transforms-math.ts`: the pure rules.
- `src/engine/functions/power-transforms.ts`: argument reading and registration (spills).
- `src/engine/functions/index.ts`: import. README: a paragraph and the names in the Statistical list.

## Verification

- `tests/tools/generate_power_transforms_reference.py` (scipy 1.18.1, `uv run`) writes
  `tests/engine/fixtures/power-transforms-reference.json` over generated samples (lognormal, uniform,
  both signs, ties, tiny and huge, two values) and fixed cases (the issue's examples, constant data,
  zeros, a zero, all negative): winsorize at several limits, both transforms and both llfs at fixed
  lambdas, and the maximum-likelihood lambda with its transformed values and llf.
- `tests/engine/test_powerTransformsReference.ts`: winsorize exactly; fixed-lambda transforms and the
  llfs within 1e-12 relative; the found lambda within 1e-6 of scipy's, the likelihood at it no lower
  than at scipy's, and the transformed values within 1e-6 relative.
- `tests/engine/test_powerTransforms.ts`: the issue's examples, the arguments, the rules, and seeded
  properties.
- SYSTEM_PROMPT is frozen: the sentence goes on #1274.
