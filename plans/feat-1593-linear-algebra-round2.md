# Linear algebra, round 2: MEIG, MQR, MLU, MPINV, MLSTSQ, MPOWER, MEXP (#1593)

Part of #1583. Ground truth: numpy 2.5.2 (`linalg.eig`, `qr`, `pinv`, `lstsq`, `matrix_power`) and
scipy 1.18.1 (`linalg.lu`, `linalg.expm`), with fixtures from a committed generator script.

## Today

MEIGEN is `eigh` only, so `MEIGEN({0,1;-1,0})` is `#VALUE!`. LU and the pseudo-inverse live only inside
the engine (`matrix-math.ts`, `pseudo-inverse-math.ts`); MQR is `#NAME?`. #1590 added the general
eigenvalues (`general-eigen-math.ts`: balancing, Hessenberg reduction, Francis double-shift QR).

## Functions

A matrix is read as MINVERSE reads one. Every function spills; `part` is matched in any case and
another word is `#VALUE!`, as MEIGEN's.

- `MEIG(A, [part])`: numpy's `eig`. The eigenvalues in the first row, each unit eigenvector in the
  column below its value; part `"values"` or `"vectors"` answers one. A complex value or component is
  IM text, a real one a number. The QR iteration of #1590 gathers its transformations (EISPACK's hqr2),
  then back substitution on the real Schur form gives the vectors, carried back through the
  transformations and the balancing.
- `MQR(A, [part])`: numpy's `qr(A)` ("reduced"), Householder reflectors as LAPACK's geqrf/larfg make
  them, so R's diagonal carries LAPACK's signs (`R[j][j] = −sign(a)·‖column‖`, not forced positive).
  part `"Q"` or `"R"`; left out, Q above R.
- `MLU(A, [part])`: scipy's `lu(A)`, A = P·L·U by partial pivoting (the largest magnitude in the column,
  the first of ties, as getrf). part `"P"`, `"L"` or `"U"`; left out, P, L and U stacked.
- `MPINV(A, [rcond])`: numpy's `pinv`, rcond 1e-15 by default.
- `MLSTSQ(A, B, [rcond])`: numpy's `lstsq`, rcond `ε·max(rows, columns)` by default. Spills x, then a
  row holding the rank.
- `MPOWER(A, n)`: numpy's `matrix_power` (binary powering; the inverse first for n < 0).
- `MEXP(A)`: scipy's `expm`, scaling and squaring with a Padé approximant of degree 3, 5, 7, 9 or 13
  chosen from the 1-norm (Higham 2005).

Stacked parts of different widths are padded with `#N/A`, as VSTACK pads.

## Decisions

- Order of MEIG's values: numpy's `eig` leaves the order to LAPACK. MEIG sorts by real part, then
  imaginary part (the order POLYROOTS uses), so the answer does not depend on the algorithm's path.
- Phase of a vector: unit length, its component of largest magnitude (the first of ties) real and
  positive. numpy makes that component real but leaves its sign; MEIGEN's sign rule is the same.
- `pseudo-inverse-math.ts` gains one shared SVD solve for MPINV, MLSTSQ and the existing
  `minimumNormSolution`; the existing caller's answers must stay bitwise identical, proved by running
  the old and new code side by side over generated designs.
- `generalEigenvalues` must stay bitwise identical when the iteration starts gathering transformations,
  proved the same way.

## Errors

- A not square where it must be (MEIG, MPOWER, MEXP): `#VALUE!`, as MSOLVE. B of another height in
  MLSTSQ: `#VALUE!`.
- n not whole, a singular A with n < 0, rcond below 0, an entry or answer past the largest number, and
  a QR iteration or SVD that does not settle: `#NUM!`.
- Defective matrices answer what the algorithm gives, as numpy's: repeated values with vectors that may
  be nearly parallel. The README says so.

## Tests

- `tests/tools/generate_linear_algebra_round2_reference.py` (numpy 2.5.2, scipy 1.18.1) writes the
  fixture; values are compared within a tolerance scaled by the condition, vectors after the same
  phase rule.
- Properties with a printed seed (`LINALG2_SEED`): A·v = λ·v and unit length; Q orthonormal and Q·R = A;
  P·L·U = A with |L| ≤ 1; the Penrose conditions for MPINV; Aᵐ⁺ⁿ = Aᵐ·Aⁿ; e^A·e^−A = I.
- Argument rules both ways: shapes, parts, rcond, n, blanks, text, error cells.
