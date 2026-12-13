# feat: PCHIP, Akima, smoothing spline, isotonic regression and scattered 2-D data (#1664)

Part of #1675.

## Goal

Interpolation and smoothing beyond SPLINE's two cubic splines, matching scipy 1.18.1 and
scikit-learn 1.10.0:

- `SPLINE(x, known_x, known_y, [method])` gains the methods `"pchip"` (`PchipInterpolator`), `"akima"`
  and `"makima"` (`Akima1DInterpolator(method=…)`) beside `"not-a-knot"` and `"natural"`.
- `SMOOTHSPLINE(x, known_x, known_y, [lam])` — `make_smoothing_spline(known_x, known_y, lam=lam)(x)`,
  lam chosen by GCV when left out.
- `ISOTONIC(known_y, [known_x], [increasing])` — `IsotonicRegression(increasing=…).fit_transform(x, y)`.
- `GRIDDATA(points, values, xi, [method])` — `griddata(points, values, xi, method=…)` with `"linear"`,
  `"nearest"` and `"cubic"` (Clough-Tocher).
- `RBF(points, values, xi, [smoothing])` — `RBFInterpolator(points, values,
  kernel="thin_plate_spline", smoothing=…)(xi)`.

## Reuse

- SPLINE's known points, its x read elementwise, the power-of-two shift (`interpolationScale.ts`) and
  the cubic Hermite piece (`interpolation-math.ts`) serve PCHIP and Akima, which only choose the slopes.
- GCV's minimum is found by the existing port of scipy's bounded minimizer (`boundedMinimum`).
- Known x and y are read by `seriesArg`; point tables by `matrixArg`; the points asked by
  `numberCellsArg`, as INTERP2 reads its x and y.
- The thin-plate system is solved by the engine's LU (`matrix-math.ts`).

## Files

- `monotone-spline-math.ts` — PCHIP and Akima/makima knot slopes.
- `smoothing-spline-math.ts` — the Reinsch form of the penalised fit, GCV with the band of the inverse
  by Hutchinson and de Hoog, evaluation of the natural cubic spline.
- `isotonic-math.ts` — ties pooled by weighted mean, then pool-adjacent-violators.
- `delaunay-math.ts` — sweep triangulation then Lawson flips; neighbours of triangles and vertices.
- `scattered-interpolation-math.ts` — linear (barycentric) and nearest.
- `clough-tocher-math.ts` — scipy's global gradient estimate (Gauss-Seidel in point order, its
  tolerance and iteration cap) and its Clough-Tocher patch.
- `thin-plate-math.ts` — the thin-plate spline with its linear polynomial, shifted and scaled as scipy.
- `smoothing.ts`, `scattered-interpolation.ts` — registration; `interpolation.ts` takes the new methods.
- `tests/tools/generate_interpolation_round2_reference.py` → fixture, and
  `tests/engine/test_interpolationRound2.ts` (fixture, argument cases both ways, seeded properties).

## Decisions

- Akima and makima answer `#N/A` outside the known x, as scipy's default `extrapolate=False` gives NaN;
  PCHIP extends its end pieces, as scipy's default does.
- Unsorted or repeated known x is `#NUM!`, as SPLINE answers today (the issue says `#VALUE!`; SPLINE's
  existing rule is kept so the methods agree).
- SMOOTHSPLINE needs five points (`#NUM!` otherwise, scipy raises); a negative lam is `#NUM!`.
- ISOTONIC pools tied x by their mean before fitting, as scikit-learn does, so tied points share a value.
- GRIDDATA and RBF: points are two columns, one row per point; xi likewise; the answer is a column, one
  value per row of xi. Outside the convex hull linear and cubic are `#N/A`. Fewer than three points, all
  on one line, or a repeated point is `#NUM!` for linear, cubic and RBF (Qhull and scipy's solver fail or
  keep one silently); nearest takes the first of points at one distance.
- Four or more points on one circle can be triangulated more than one way; Qhull picks one, so the
  fixture avoids them and the README says so.
- Tolerances: closed forms at 1e-12 of the data's scale where the fixture shows it holds; the GCV choice
  of lam is pinned on the GCV value at the optimum and the fitted values to a stated tolerance.
