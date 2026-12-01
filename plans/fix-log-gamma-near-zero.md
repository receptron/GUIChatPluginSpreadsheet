# Fix: ln Γ close to 0 (#340)

## Problem

Below ½, `logGamma` read the Lanczos sum directly.

- The sum is dominated by a term in 1/x, so it lost digits as x nears 0: `GAMMALN(1E-10)` was right to only 9 digits.
- It overflowed to `Infinity` below about 1e-17.

The distributions that take a small shape read the same value:

- `BETA.DIST` with tiny α and β answered a negative probability.
- `GAMMA.DIST` with a shape of 1e-12 lost four digits of 1 − P.

## Change

`logGamma(x)` below ½ is `ln Γ(x + 1) − ln x`. From ½ up it is unchanged. The threshold is where a sweep against `math.lgamma` showed the identity no better.

## Verification

- `tests/engine/test_logGammaNearZero.ts`:
  - `math.lgamma` references from 1e-300 to ½;
  - GAMMALN, GAMMALN.PRECISE, and GAMMA.DIST against 1 − k E₁(1);
  - generated checks, with the seed printed: the two paths agree across the switch, and BETA.DIST with tiny shapes stays in [0, 1].
- A differential against main over generated formulas. CHISQ, T, F, POISSON and GAMMA are unchanged. GAMMALN, BETA.DIST, GAMMA.DIST, GAMMA.INV and BETA.INV change only when a shape is below ½. At the worst points the new value is the right one (checked analytically).
