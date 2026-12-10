# feat: LOWESS (#1486)

## Goal

`LOWESS(known_y, [known_x], [frac], [iterations], [delta])` = statsmodels 0.15.0
`statsmodels.nonparametric.smoothers_lowess.lowess(y, x, frac=, it=, delta=, return_sorted=False)`:
the locally weighted fit at each point, spilled in the order and direction of known_y.

## Rules

- known_y and known_x are series, as INTERP reads them: one row or one column of numbers, a blank or
  text `#VALUE!`, an error the answer. known_x left out is 1, 2, 3, …; of another length `#N/A`.
- frac (2/3 by default) must lie in [0, 1], as statsmodels requires (`#NUM!`). Each fit uses the
  k = int(frac·n + 1e-10) nearest points, at least 2 and at most n.
- iterations (3 by default) is truncated and must lie in 0 … a cap (`#NUM!` outside): statsmodels
  has no cap, but each pass is a full fit, so a cell must not run without bound.
- delta (0 by default) must not be negative (`#NUM!`): points within delta of the last fit are
  interpolated, as statsmodels' `update_indices` skips them.
- The fit is statsmodels' Cython loop step for step: the sliding neighbourhood, tricube weights
  times the robustness weights, a point fitted as its own y when fewer than two weights pass 1e-12,
  the weighted line through the neighbourhood, tied x copying the fit before them, and the bisquare
  robustness weights from six times the median absolute residual.
- Points are sorted by x stably. statsmodels' `argsort` is not stable for tied x; the reference
  script sorts stably itself and passes `is_sorted=True`, so the fixture states the stable rule.

## Files

- `src/engine/functions/lowess-math.ts`: the fit.
- `src/engine/functions/lowess.ts`: argument reading and registration (spills).
- `src/engine/functions/index.ts`: import. README: a paragraph and the name in the list.

## Verification

- `tests/tools/generate_lowess_reference.py` (statsmodels 0.15.0, `uv run`) writes
  `tests/engine/fixtures/lowess-reference.json`: generated series (smooth curves with noise, outliers,
  tied and integer x, constant y) over random frac, iterations and delta.
- `tests/engine/test_lowessReference.ts`: every fitted value within the fixture tolerance.
- `tests/engine/test_lowess.ts`: worked examples, the arguments and errors, and seeded properties
  (a straight line is reproduced, the fit does not depend on the order of the points).
- SYSTEM_PROMPT is frozen: the sentence goes on #1274.
