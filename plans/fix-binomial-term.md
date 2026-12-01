# Fix: the binomial family's terms for any trial count (#339)

## Problem

`binomialPmf`, `negativeBinomialPmf`, `hypergeometricPmf` and `poissonPmf` wrote each term as a
difference of `logGamma` values plus the powers.

- These subtract numbers near n ln n, so digits cancel as the trial count grows. The middle term of `BINOM.DIST` was already wrong in the second digit at 1e15 trials, and overflowed to `Infinity` near 1e17.
- Past about 1e305 the logs overflow, and the term becomes `Infinity − Infinity = NaN`.

`NaN` then reached the cell.

The cumulative side, through the incomplete beta, also returns `NaN` at such sizes. `BINOM.INV` never ended past 2^53 trials, because `middle + 1` rounds back to `middle`.

## Change

- `binomialTerm.ts` (pure): Loader's saddle-point term, as in R's `dbinom_raw`. It is built from the Stirling remainder and the deviance `bd0`. The Poisson term uses the same parts (R's `dpois_raw`).
- The binomial, negative binomial, hypergeometric and Poisson mass functions use it. The hypergeometric term is a ratio of three binomial terms at p = n / N.
- `finiteOrNum` (moved to spreadsheet-errors.ts, shared with GAMMA): BINOM.DIST, BINOM.INV, BINOM.DIST.RANGE, NEGBINOM.DIST, HYPGEOM.DIST and POISSON.DIST answer `#NUM!` for a non-finite result.
- `binomialQuantile`: midpoints taken as low + ⌊(high − low)/2⌋, a step cap, and NaN when the cumulative cannot be computed.

## Out of scope

The cumulative values for large shapes are inaccurate (not only NaN): #349.

## Verification

- Exact references from Python (`comb` and `Fraction`, `Decimal` for Poisson), in `tests/engine/test_binomialTerm.ts`.
- Generated: the terms sum to 1, the symmetry x ↔ n − x, and the step ratio.
- A differential against main over generated moderate inputs. The mass functions move only where main had lost digits: at the worst points, the new value matches the exact reference and main's does not. The cumulative functions and BINOM.INV are unchanged.
