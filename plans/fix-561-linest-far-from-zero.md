# Fix #561: LINEST and LOGEST on x far from 0

## Problem

On x whose spread is small against its distance from 0, LINEST's coefficients and its statistics rows lose digits. SLOPE, INTERCEPT and RSQ over the same data are right, so one workbook shows two different lines.

## Cause

`fitRegression` (`src/engine/functions/linest-math.ts`) orthogonalises the design by modified Gram–Schmidt, but takes y's share along each direction from y itself. After the constant direction, a direction sums to rounding rather than 0, and every term carries y's mean, so the share is a difference of large terms. `linestTable` then builds the fitted values as `constant + Σ coefficient·x`, cancelling terms far larger than y.

## Change

- One helper, `projectedOut`, takes a vector's share along each basis direction from what the directions before it left. It serves both the orthogonalisation of the columns (as before) and y.
- The fit keeps y's residual. The fitted values are y less the residual, and the residual sum of squares is the residual's.
- `unscaledFit` scales the residuals back with y.

## Out of scope

- Data at the limit of double precision, such as x near 1E9 with a spread near 1E-3, or two x columns that differ only in their last digits. A column judged collinear there is left out, as Excel documents; the tolerance is unchanged.
- SKEW and KURT on data far from 0, which lose digits for the same kind of reason but only far past ordinary data. They are noted in the PR, not changed.

## Tests

- `tests/tools/generate_linest_reference.py` gains cases with x far from 0, solved exactly; the fixture is regenerated with `uv run tests/tools/generate_linest_reference.py`.
- `tests/engine/test_linest.ts`:
  - the issue's data, against exact values;
  - a generated property: over one x far from 0, LINEST's slope, constant and r² equal SLOPE's, INTERCEPT's and RSQ's.
