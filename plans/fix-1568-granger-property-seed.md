# fix: GRANGER.TEST scaling property fails for some seeds (#1568)

## Problem
The property "gives chi-square as rows·lags·F / df den, and is unchanged by scaling and shifting
either series" in `tests/engine/test_grangerKpss.ts` fails for `GRANGER_KPSS_SEED=402505`: the F cell of
the shifted and scaled series differs from the original's by more than the property's relative
tolerance.

## Diagnosis
- Scaling by a power of two is exact; the shift is not: `y + 3` and `x - 7` round each value, so the
  moved series is slightly different data.
- In the failing case the lag explains almost nothing (F near zero). F and chi-square are multiples
  of (restricted SSR − SSR) / SSR, a difference of two nearly equal sums, which keeps only the digits
  the lags explain. Any method that forms that difference in doubles loses the rest.
- Checked against exact rational arithmetic and statsmodels 0.15.0 `grangercausalitytests` on the
  failing data: the exact F is all but unchanged by the shift, and the engine's F is as close to the
  exact answer as statsmodels' own on both the original and the shifted series. The engine follows
  statsmodels' method; the property asks for digits that method does not keep.

## Change
Fix the property, not the generator: compare F and chi-square through the ratio of the two SSRs
(1 + F·lags / df den, 1 + chi-square / rows), which the shift's rounding changes only in its last few
digits, at a tolerance of its own (SSR_RATIO_TOLERANCE, far tighter than the cells' tolerance, so a
change in F well above that rounding still fails); every other cell is compared as before.

## Verification
- `GRANGER_KPSS_SEED=402505` passes.
- A seed sweep over a wide range runs the old and new property over the same generated cases and
  counts failing seeds for each; a mutation run (F of the moved table nudged) shows the new property
  still fails when F really changes.
- Full gate: format, lint, build, typecheck, test, test:engine, quality.
