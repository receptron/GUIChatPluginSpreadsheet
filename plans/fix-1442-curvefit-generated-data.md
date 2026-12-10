# fix: CURVEFIT generated-data property fails on some seeds (#1442)

## Problem

`tests/engine/test_curvefit.ts`, "recovers each named model's parameters from exact data, starting from its
own default start", draws a new seed from the clock on every run. On some seeds one case answers `#NUM!`, and
the test fails. The issue's seed 554903 reproduces it on main.

## Diagnosis: a test-design defect, not an engine defect

The old property's loop was replayed over a wide seed range, and every failing case was recorded with its data
and start. Each failing case was then fitted with scipy's `curve_fit` (scipy 1.18.1, numpy 2.5.2, run with
`uv run --with`) from the same default start.

- Every failure is `#NUM!` because the evaluation budget runs out. None is a wrong estimate.
- The failures are logistic cases, plus a rare `exp_offset` or Gompertz one.
- scipy's `curve_fit` with its default `maxfev` fails on nearly all of the same cases ("Optimal parameters not
  found"). With a very large budget, both scipy and the engine reach the true parameters.
- Over every generated case of the three-parameter models in a block of seeds, the engine and scipy fail at about
  the same rate, mostly on the same cases. Each fails a few cases that the other solves. The engine is not worse
  than scipy.
- What the failing cases share is data that pin the parameters only loosely. For the logistic, the points sit
  almost all in one tail, where the ceiling L and the midpoint x0 trade off. The condition number of the
  Jacobian at the true parameters is the measure. Each column is scaled by 1 + |p|, the units the estimates
  are checked in. Every failure, of either implementation, has a large condition number. Below a decade under
  the least of them, neither implementation failed anywhere in the sweep.

So the old property claimed something that scipy's `curve_fit` does not do either: it expected a fit from the
default start within the budget on every dataset the generator draws. Narrowing the generator would only hide
the data CURVEFIT really meets. The property is changed instead, to what is true.

## Change (test only)

The generator is unchanged. The property becomes:

1. Whenever CURVEFIT answers on exact data, its estimates are the true parameters, and the work stays within
   the budget. It never settles on wrong parameters. This is checked for every generated case.
2. Where the data pin the parameters well (scaled condition number at most `WELL_CONDITIONED`), it must answer.
   `WELL_CONDITIONED` sits a decade under the least condition at which either implementation was seen to
   fail.
3. Every model has at least one well-conditioned case in a run, so property 2 can never pass because it checked
   nothing.

The engine (`levenberg-marquardt.ts`, `curvefit-starts.ts`) is not changed.

## Verification

- The issue's seed passes.
- The new property's code, copied verbatim into a harness that loops over seeds, has no failures over a wide
  seed range. The PR states the range.
- With `WELL_CONDITIONED` set to infinity, the harness fails on the issue's seed (property 2 is real). With it
  set to 0, it fails on every seed (property 3 is real).
- The scripts and the measurement tables are in the PR's comments.
