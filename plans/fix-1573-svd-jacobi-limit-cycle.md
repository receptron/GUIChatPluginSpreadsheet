# MSVD, MRANK and MNORM answer #NUM! for some ordinary matrices (#1573)

## Problem

`tests/engine/test_linearAlgebra.ts` fails for seed 709199. Seed 709277 inside that run builds a well-conditioned 4×4 matrix, and `MNORM(…,"nuc")` answers `#NUM!` for it. numpy.linalg (2.5.2) answers it normally: singular values 183.18, 57.64, 32.56, 4.31.

The one-sided Jacobi SVD (`svd-math.ts`) rotates a pair of columns while their cross term |γ| exceeds ε·√(αβ). Computing γ as a dot product of length m already rounds by up to about m·ε·‖x‖‖y‖, so for some matrices the rotation cannot bring γ under ε·√(αβ). γ then flips sign every sweep, and the sweep limit runs out. The checkSvd and checkRank properties hit this the same way.

## Approach

- The SVD rotates only while |γ| exceeds the rounding bound of the dot product that measures it: m·ε·√(αβ), m being the column length. `needsRotation` takes the relative tolerance as an argument. The eigen sweep (two-sided, on matrix entries, not dot products) keeps ε: a sweep of generated cases finds no eigen failure.
- The threshold is never tighter than before, so no matrix that settled before can stop settling.

## Verification

- The reported seed, and a sweep of the generated checks over a wide seed range, before and after.
- Old against new over generated matrices: where the old code answered, the singular values agree to the property tolerance; where it answered `#NUM!`, the new answer passes the same properties.
- The failing matrix as a numpy reference case, written by `tests/tools/generate_linear_algebra_reference.py`.
- `needsRotation` covered in both directions.
