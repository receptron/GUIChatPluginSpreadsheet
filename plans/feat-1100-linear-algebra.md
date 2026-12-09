# Linear algebra: solve, eigen, SVD, Cholesky, rank, trace and norm (#1100)

MMULT, MINVERSE, MDETERM and MUNIT exist. Seven functions are added, none an Excel or Google
Sheets name, each spilling where it answers a matrix. Ground truth is numpy (`numpy.linalg`).

| Function | numpy | Answer |
|---|---|---|
| `MSOLVE(A, B)` | `solve(A, B)` | X with A·X = B; B one or more columns |
| `MEIGEN(A, [part])` | `eigh(A)` | symmetric A: eigenvalues, then eigenvectors as columns |
| `MSVD(A, [part])` | `svd(A, full_matrices=False)` | singular values, then U, then V |
| `MCHOLESKY(A)` | `cholesky(A)` | lower-triangular L with L·Lᵀ = A |
| `MRANK(A, [tol])` | `matrix_rank(A, tol)` | how many singular values exceed tol |
| `MTRACE(A)` | `trace(A)` | the sum of the diagonal |
| `MNORM(A, [ord])` | `norm(A, ord)` | Frobenius by default |

## Layout and conventions

- MEIGEN answers n+1 rows by n: the eigenvalues in the first row, ascending (numpy's eigh order),
  and under each its unit eigenvector. `part` "values" answers the first row alone, "vectors" the
  rest.
- MSVD with k = min(m, n) answers 1+m+n rows by k: the singular values descending (numpy's order),
  then U (m×k), then V (n×k, not Vᵀ, so each column holds σⱼ, uⱼ and vⱼ together). `part` "values",
  "U" or "V" answers one block.
- Signs: numpy's are implementation-defined. Each eigenvector, and each left singular vector uⱼ
  (vⱼ flipped with it, so U·S·Vᵀ is unchanged; scikit-learn's `svd_flip` rule), is turned so that
  its component of largest magnitude is positive; among components within a relative 1e-9 of that
  magnitude, the first is used, so rounding cannot flip a tie. The fixture generator applies the
  same rule to numpy's output.
- A repeated eigenvalue or singular value has no unique vectors; any orthonormal basis is right.
  The fixture holds vectors only where the gaps are wide; elsewhere the tests check properties.
- A singular value at or below the largest times machine epsilon has its u completed to an
  orthonormal set (Gram–Schmidt over the unit vectors), as numpy answers some orthonormal vector.

## Errors

- A cell that is not a number is `#VALUE!` and an error cell is that error, as MINVERSE reads a
  matrix (`matrixArg` from matrix.ts).
- Not square where a square matrix is needed (MSOLVE's A, MEIGEN, MCHOLESKY, MTRACE) `#VALUE!`, as
  MINVERSE; B with a height other than A's `#VALUE!`. numpy's `trace` sums the diagonal of a
  rectangular array too; MTRACE refuses one, as the trace is defined for a square matrix only.
- Singular A in MSOLVE: `#NUM!`, decided as MINVERSE decides it (a pivot exactly 0 in the same LU),
  where numpy raises `LinAlgError`.
- MEIGEN and MCHOLESKY need a symmetric matrix: an entry differing from its mirror by more than
  1e-10 of the largest magnitude is `#VALUE!` (numpy reads one triangle and ignores the other, which
  would answer for a matrix the author did not mean); within that, the average of the two is used.
- MCHOLESKY of a matrix that is not positive definite (a pivot at or below 0): `#NUM!`.
- MRANK's tol below 0 `#NUM!`; left out it is σmax·ε·max(m, n), numpy's default (ε taken first so
  σmax near the largest number does not overflow it).
- An answer past the largest number `#NUM!`.

## MNORM's ord

A matrix takes numpy's matrix orders: left out or "fro" Frobenius, "nuc" nuclear, 1 / -1 the
largest / smallest column sum of magnitudes, 2 / -2 the largest / smallest singular value, "inf" /
"-inf" the largest / smallest row sum. A single row or column is read as numpy's 1-D vector for a
number or "inf" / "-inf" (any p: (Σ|x|ᵖ)^(1/p), 0 counting the non-zero entries, "inf" the largest
magnitude, "-inf" the smallest), so a row and a column give the same answer; "fro" and "nuc" read it
as a matrix (both the Euclidean length). Any other ord `#VALUE!`.

## Algorithms

- MSOLVE reuses MINVERSE's LU decomposition (scaled partial pivoting) per column of B, after each
  equation (a row of A with the same row of B) is shifted by the power of two that brings that row
  of A's largest entry into [1, 2). X is unchanged and the shift exact, so entries near the largest
  number cannot overflow the elimination (`{1E308,1E308;1E308,-1E308}·X = {1E308;0}` is 0.5, 0.5;
  numpy itself answers 1, 0 there), and rows far apart in size cannot underflow one another
  (`{1E308,0;0,1E-308}·X = {1E308;1E-308}` is 1, 1). Only an entry more than 2^1074 below its own
  row's largest is lost, below that row's rounding; a matrix singular after that is `#NUM!`.
  MINVERSE has the elimination overflow too (#1365, outside this change).
- MEIGEN: cyclic Jacobi on the whole matrix shifted by the power of two that brings its largest
  entry into [1, 2) (an entry more than 2^1074 below it is lost, as numpy's eigh and svd lose 1E-308
  beside 1E308), rotating while an
  off-diagonal entry exceeds both ε·√|aₚₚaqq| and ε² times the matrix's size (below that it is
  rounding, and rotating it only shrinks it towards underflow, sweep after sweep: an exactly
  rank-one matrix hit the sweep limit without that floor), with a fixed sweep limit (`#NUM!` if
  reached). Simple, and its cost grows with the cube of the size.
- MSVD (and MRANK, MNORM's 2, -2 and "nuc"): one-sided Jacobi (Hestenes) on the columns of A, or of
  Aᵀ when it is wider than tall, with the same threshold (on the squared lengths) and limit.
- MCHOLESKY: the Cholesky–Banachiewicz recurrence.

## Files

- `src/engine/functions/linear-algebra-math.ts`: symmetry, signs, solve, Cholesky, trace, rank, norm.
- `src/engine/functions/eigen-math.ts`, `src/engine/functions/svd-math.ts`: the Jacobi methods.
- `src/engine/functions/linear-algebra.ts`: handlers and registration (category Mathematical).
- `matrix.ts` / `matrix-math.ts`: `matrixArg`, `decompose` and `solve` exported.
- `tests/tools/generate_linear_algebra_reference.py` (numpy pinned) writes
  `tests/engine/fixtures/linear-algebra-reference.json`, with the command in its docstring.
- `tests/engine/test_linearAlgebra.ts`: the fixture; the rules both ways (singular, not square,
  not symmetric, not positive definite, non-numeric cells, 1×1, bad ord/part/tol); generated
  matrices with a printed seed against A·X = B, A·v = λv with orthonormal V, U·S·Vᵀ = A with
  orthonormal U and V, L·Lᵀ = A, the rank of a product of rank r, the norms from the singular
  values, the trace as the sum of eigenvalues; and a time budget at a large size.
- README: the names under Mathematical and a paragraph. SYSTEM_PROMPT is frozen (#1274): the
  sentence goes on #1274.
