# feat: INTERP and SPLINE, y at new x from known points (#1095)

`INTERPOLATE` fills gaps by position; nothing answers y at an arbitrary x from known (x, y) points. This adds two functions, neither in Excel's nor Google Sheets' catalog:

- `INTERP(x, known_x, known_y)`: numpy `interp(x, xp, fp)`. Linear between the neighbouring known points; at or before the first known x, the first y; at or after the last, the last y (numpy's clamped ends, its default `left`/`right`).
- `SPLINE(x, known_x, known_y, [boundary])`: scipy `CubicSpline(xp, fp, bc_type)(x)`. boundary `"not-a-knot"` (the default, as scipy's) or `"natural"` (second derivative 0 at both ends), in any case; another is `#VALUE!`. Outside the known range it extends the end pieces, as scipy's default `extrapolate=True`. Two points give the straight line through them and three, under not-a-knot, the parabola through them, as scipy special-cases them.

Argument order follows numpy (`x, xp, fp`), not Excel's FORECAST (`x, known_y, known_x`); the README says so.

## Reading

- known_x and known_y: one row or one column each, read as the time-series functions read a series (`seriesArg`): a blank or non-numeric text is `#VALUE!`, an error cell is that error. Different lengths are `#N/A`, as Excel's paired functions answer.
- known_x must rise strictly: unsorted or repeated x is `#NUM!` (scipy raises; numpy's answer is undefined there). SPLINE needs two points (`#NUM!` with one); INTERP takes one, answering its y everywhere, as numpy does.
- x is one value, read as FORECAST reads its x. An array or range of x answers element by element (registered beside FORECAST in the registry's one-value-beside-a-list places), so a column of x spills a column of y.

## Spline

The slopes at the knots solve scipy's tridiagonal system (same rows, so the same not-a-knot and natural conditions); each piece is the cubic Hermite polynomial scipy builds from them. The tridiagonal solve uses partial pivoting, since the not-a-knot rows are not diagonally dominant. Pure rules in `src/engine/functions/interpolation-math.ts`.

## Verification

- `tests/tools/generate_interpolation_reference.py` (seeded, numpy/scipy pinned in its header) writes `tests/engine/fixtures/interpolation-reference.json`; `tests/engine/test_interpolationReference.ts` compares every case at a relative error of 1e-9. Cases cover x inside, outside and on the knots, both boundaries, two and three points, uneven spacing.
- Unit tests both directions: the issue's numpy/scipy examples, unsorted and repeated x, mismatched lengths, blank and text in known data, error cells, a column of x, a bad boundary name.
- Mutation check of each rule (clamping, slope, boundary rows, Hermite coefficients, interval search) against the reference test.

Left out: the optional spline method on `INTERPOLATE` (pandas `interpolate(method="spline")` fits FITPACK's smoothing spline, a different rule); a follow-up if wanted.
