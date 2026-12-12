# Two-dimensional interpolation on a grid: INTERP2 (#1604)

Part of #1583. Ground truth: scipy 1.18.1's `scipy.interpolate.RegularGridInterpolator` (methods
`"linear"`, `"nearest"`, `"cubic"`), with fixtures from a committed generator script.

## Today

INTERP, SPLINE and INTERPOLATE work in one dimension. A table with two keys (tax by income and year, a
pressure-temperature table, a rate grid by term and amount) needs nested INDEX/MATCH and hand-written
bilinear arithmetic. Probed on main: `INTERP2` is `#NAME?`.

## Function

`INTERP2(x, y, grid_x, grid_y, grid_values, [method], [extrapolate])`

- grid_x runs along the top and grid_y down the side; grid_values has a row per y and a column per x.
  The axes are series, read as INTERP reads its known points, and grid_values as MINVERSE reads a matrix.
- x and y may each be one value or a range or array. Arrays of one shape are answered pair by pair, and
  a single value pairs with every cell of the other; an error cell stays in its own place.
- method `"linear"` (the default) is bilinear on the cell holding the point, `"nearest"` the value at
  the nearest grid point (a point halfway takes the lower one, as scipy), and `"cubic"` the tensor
  product of not-a-knot cubic splines (SPLINE's spline along each axis). The method is matched in any case.
- extrapolate FALSE (the default) answers `#N/A` outside the grid (scipy's `bounds_error=True`); TRUE
  extends the edge cells or the end pieces of the splines (scipy's `fill_value=None`).
- The cell along each axis is found as scipy finds it (searchsorted, then clamped), so a point on an
  inner grid line takes the cell ending there.

## Errors

- grid_values not a row per y and a column per x, or x and y arrays of different shapes: `#N/A`.
- An axis not strictly rising, or `"cubic"` with fewer than four points on an axis: `#NUM!`. scipy also
  accepts a falling axis; the issue asks for SPLINE's rule, and the README says so.
- A blank or text in grid_values: `#VALUE!`. Another method: `#VALUE!`. A result past the largest
  number: `#NUM!`.

## Tests

- `tests/tools/generate_interp2_reference.py` (scipy 1.18.1) writes the fixture: each method, inside
  points, grid lines and corners, points outside with and without extrapolation, uneven spacing and
  single-point axes for linear and nearest.
- Properties with a printed seed (`INTERP2_SEED`): every method answers a grid value at a grid point;
  linear reproduces a plane a + b·x + c·y exactly within rounding; cubic reproduces a bicubic polynomial;
  nearest answers one of the grid values; and the answer is the same with x and y swapped together with
  the grid transposed.
- Argument rules both ways: shapes, methods, flags, blanks, text, error cells, arrays of x and y.
