# BETA.DIST, BETADIST and BETA.INV with shapes near the largest number (#445)

## Problem

#435 calculates the incomplete beta near its mean for large shapes. Away from the mean, the continued fraction's front underflows to 0 and its terms overflow to NaN, so the CDF is `#NUM!` where it is 0 or 1. The density's logarithms cancel near the mean: `BETA.DIST(0.5,1E200,1E200,FALSE)` is 0 where it is about 1.128E100, and at shapes of 1E10 it has already lost digits. BETA.INV inverts the CDF, so it answered 0 for a median of 0.5.

## Approach

- `special-functions.ts` (`regularizedBetaFromLogs`): when the front's logarithm is below the smallest double even after allowing for the rounding of its three terms, the answer is the limit, 0 below the mean and 1 above it. Near the mean the terms cancel and can round past the front, so the rule does not apply there; #435's expansion has those x. Where the front underflows on ordinary shapes, the fraction times 0 was already 0 or 1, so nothing changes.
- `distribution-families-math.ts` (`betaDensity`): in #435's near-mean region the density is Stirling's form √(αβ/2π(α+β)) · e^(−f−δ) / (x(1−x)), with f through λ and log1pmx as #435 writes it. Elsewhere it is unchanged.
- `special-functions.ts` (`logBeta`): with both shapes near 1E307 its ln Γ terms overflow (Infinity − Infinity) though ln B is finite. Only then, it is Stirling's form with each ratio's logarithm through log1p and p + q never formed. Wherever the current form is finite it is kept.
- The front's logarithm is −Infinity when a·ln x is past the largest number; the front then vanishes too.
- BETA.INV follows from the CDF; BINOM.DIST and NEGBINOM.DIST with counts near the largest number (`BINOM.DIST(4E307,1E308,0.5,TRUE)`, `BINOM.DIST(0,1E308,0.5,TRUE)`) go through the same incomplete beta and answer 0 or 1. `test_binomialTerm.ts` had pinned `BINOM.DIST(0,1E308,0.5,TRUE)` as `#NUM!` (its value is ½^1E308, 0) and `BINOM.INV(1E308,0.5,0.5)` as `#NUM!`, which came from the cumulative being NaN; the search now ends at the median, 5E307.
- F.DIST with huge degrees of freedom stays `#NUM!`: Excel answers `#NUM!` for a df of 10^10 or more.

## Verification

- Old against new over generated ordinary distribution calls: no answer changes.
- Old against new near the largest number over every registered function: only BETA.INV, BETAINV and BETADIST change, from 0 or `#NUM!` to their answers.
- `tests/engine/test_betaHugeShapes.ts`:
  - the reported formulas;
  - a generated check that far from the mean the CDF is its limit and never `#NUM!`;
  - a generated check of the near-mean density against the exact density (BigInt factorials) for integer shapes.
