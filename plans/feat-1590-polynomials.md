# Polynomials: POLYFIT, POLYVAL, POLYROOTS, POLYDER, POLYINT (#1590)

Part of #1583. Ground truth: numpy 2.5.2's `numpy.polynomial.polynomial` module (`polyfit`, `polyval`,
`polyroots`, `polyder`, `polyint`).

## Today

`LINEST(y, x^{1,2,3})` fits a polynomial highest degree first, and SERIESSUM evaluates a power series.
Nothing finds the roots of a polynomial or differentiates or integrates one exactly. Probed on main
00e49d8b: every POLY name is `#NAME?`.

## Functions

Coefficients run lowest degree first, as numpy.polynomial and SERIESSUM order them. A coefficient list,
x, y and the weights are series: one row or one column of numbers, read as INTERP reads its known
points (a blank or text that is not a number is `#VALUE!`, an error cell is the answer).

- `POLYFIT(x, y, degree, [weights])`: numpy's `polyfit(x, y, deg, w=weights)`. The Vandermonde columns
  are scaled to unit length and solved by least squares through the existing SVD, singular values at
  or below `len(x)·ε` of the largest taken as zero (numpy's default rcond). Spills along x.
- `POLYVAL(x, coefficients)`: Horner's rule as numpy's `polyval`. x may be one value or a range or array;
  each cell is answered in place.
- `POLYROOTS(coefficients)`: trailing zeros trimmed, then degree 1 is `-c0/c1` and higher degrees are
  the eigenvalues of numpy's rotated companion matrix, sorted by real part, then imaginary part. A
  complex root is IM text (`1+2i`), a real one a number. Spills along the coefficients.
- `POLYDER(coefficients, [m])`, `POLYINT(coefficients, [m], [constants])`: as numpy (no trimming;
  `m` at or past the length differentiates to `0`; integration constants at the lower bound 0).

## General eigenvalues

POLYROOTS needs the eigenvalues of a non-symmetric matrix. `general-eigen-math.ts` holds them: balancing
(as LAPACK's gebal scales), Householder reduction to upper Hessenberg form, and the Francis double-shift
QR iteration (EISPACK's hqr), each step a small pure function. #1593's MEIG builds on it.

## Errors

- x and y (or the weights) of different lengths: `#N/A`.
- degree or m negative or not a whole number, more integration constants than m: `#NUM!`. A
  degree at or past the count of distinct x answers numpy's minimum-norm fit.
- All-zero coefficients for POLYROOTS: `#NUM!`; a constant: `#N/A`.
- An answer past the largest number, or a QR iteration that does not settle: `#NUM!`.

## Tests

- `tests/tools/generate_polynomial_reference.py` writes `tests/engine/fixtures/polynomial-reference.json`
  from numpy 2.5.2; `tests/engine/test_polynomials.ts` compares every case.
- Properties with a printed seed (`POLYNOMIAL_SEED`): POLYVAL at each root is near zero relative to
  the coefficients; POLYDER(POLYINT(c)) is c; a fit of degree n through n+1 points reproduces them;
  the eigenvalues sum to the trace and multiply to the determinant.
- Argument rules both ways: empty, wrong type, boundary, errors.

## Docs

README: the names in the Mathematical list and a Polynomials section that contrasts the order with
LINEST's and says a multiple root loses digits. SYSTEM_PROMPT is frozen: the proposed sentence goes on
#1274.
