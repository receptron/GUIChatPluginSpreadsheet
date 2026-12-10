# fix: CURVEFIT generated-data property fails on some seeds (#1442)

## Problem

`tests/engine/test_curvefit.ts`, "recovers each named model's parameters from exact data, starting from its
own default start", draws a new seed from the clock on every run. On some seeds one case fails, and the test
fails. The issue's seed 554903 reproduces it on main.

## Diagnosis

The old property's loop was replayed over a wide seed range, and every failing case was recorded with its data
and start. Each failing case was then fitted with scipy's `curve_fit` (scipy 1.18.1, numpy 2.5.2, through
`uv run --with`) from the same default start. Two families came out.

### 1. `#NUM!` on loosely pinned data: a test-design defect

- Almost every failure, the issue's seed included, is `#NUM!` because the evaluation budget runs out. Most are
  logistic cases; a rare one is `exp_offset` or Gompertz.
- scipy's `curve_fit` with its default `maxfev` fails on nearly all of the same cases ("Optimal parameters not
  found"). With a very large budget, both scipy and the engine reach the true parameters.
- Over every generated case of the three-parameter models in a block of seeds, the engine and scipy fail at
  about the same rate, mostly on the same cases. Each fails a few cases that the other solves. On this family
  the engine is not worse than scipy.
- The data in these cases pin the parameters only loosely. For the logistic, nearly every point sits in one
  tail, where the ceiling L and the midpoint x0 trade off. The measure used is the condition number of the
  Jacobian at the true parameters, with each column scaled by 1 + |p|, the units the estimates are checked in.
  Every failure has a large one.

The old property asked for something scipy's `curve_fit` does not do either: a fit from the default start,
within the budget, on every dataset the generator draws. Narrowing the generator would only hide data that
CURVEFIT really meets, so the property changes instead (below).

### 2. A wrong answer reported as settled: an engine defect

The wider sweep turned up a rarer case: CURVEFIT *answered*, with parameters far from the truth. The
sum of squares was still well above the rounding floor and still falling. scipy, from the same start, reports
"Optimal parameters not found". Its last iterate has a sum of squares about the same as the engine's.

Cause: the search counted a step as settled once it lowered the sum by a tiny share, or moved the parameters
by a tiny share. In a narrow valley, the damping λ·D swamps the valley's small eigenvalue of JᵀJ. Nielsen's
update then shrinks λ only a little each step, so every step is short and lowers the sum by only a little,
even though a less-damped step would go much further. A short step held back by damping is not a minimum.

Fix (`levenberg-marquardt.ts`): a step that lowers the sum counts as settled only where even the least
damping (`MIN_DAMPING`) would promise no fall above `SUM_TOLERANCE` of the sum (`isFlatAt`). Otherwise the
search goes on. It then reaches the least squares, or it runs out of budget and gives `#NUM!`, as scipy does.
A refused small step still settles, as before.

Trade-off: a few loosely pinned cases that main answered by stopping early near the truth now run out of
budget and give `#NUM!`. scipy fails most of them too. No case that main got wrong is now answered wrongly.

## Change

1. Engine: the settling rule above, plus a unit test on one case from the sweep. That test fails on main.
2. The generated property keeps its generator unchanged and checks:
   - every answer on exact data is the true parameters, within the budget. It never settles on others;
   - where the data pin the parameters well (scaled condition number at most `WELL_CONDITIONED`), there is an
     answer. `WELL_CONDITIONED` sits a decade below the smallest condition at which either implementation
     was seen to fail;
   - every model has at least one well-conditioned case in a run, so the second check is never empty.

## Verification

- The issue's seed, and the two seeds of family 2, pass.
- The new property's code, copied verbatim into a harness that loops over seeds, has no failures over a wide
  seed range. The PR states the range.
- With `WELL_CONDITIONED` set to infinity, the harness fails on the issue's seed. With it set to 0, it fails on
  every seed. Both checks therefore do real work.
- Over a block of seeds, the engine with the settling rule was compared with main on every failing case.
  Nothing main answered correctly turned into a wrong answer, and the cases that newly give `#NUM!` are listed
  in the PR.
- The scripts and the measurement tables are in the PR's comments.
