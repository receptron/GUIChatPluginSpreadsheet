# feat: random variates and quasi-random points as formulas (#1655)

Part of #1675.

## Goal

`RANDOM.DRAW(family, params, n, [seed])`, `SOBOL(d, n)`, `HALTON(d, n)` and `LHS(d, n, [seed])`, so a sheet
can draw from a named family and lay out design-of-experiments points without the `simulate` tool.

## Functions

- `RANDOM.DRAW(family, params, n, [seed])` spills n draws in a column, element for element what
  `np.random.RandomState(seed).<method>(…, size=n)` gives (numpy 2.5.2). Families are `simulate`'s, with
  params in its order: normal (mean, sd), uniform (low, high), triangular (low, mode, high), lognormal
  (mean, sigma), gamma (a, scale, [loc]), weibull (c, scale, [loc]), expon (scale, [loc]), beta (a, b,
  [loc, scale]), pert (low, mode, high). discrete and empirical are left out: SAMPLE draws rows of a range.
- `SOBOL(d, n)` spills the first n points of scipy's `qmc.Sobol(d, scramble=False)` (n a power of 2 is
  `random_base2`), one row per point. d above the supported dimension count is `#NUM!`.
- `HALTON(d, n)` spills `qmc.Halton(d, scramble=False).random(n)`.
- `LHS(d, n, [seed])` spills a Latin hypercube: each of the n strata of every dimension holds one point.

## Seeds and recalculation

The engine's RAND is not volatile: each call draws from a stream seeded by the sheet, the cell and the
call's order in the formula, so it holds still from one calculation to the next. RANDOM.DRAW and LHS
read a left-out seed the way SAMPLE does (one number from that stream), so without a seed they behave as
RAND does here (stable per cell, different between cells); with a seed they give the same draws anywhere.
A seed is a whole number 0..2^32 − 1 (SAMPLE's `sampleSeed`); outside it is `#NUM!`.

## Sharing the draws with `simulate`

`randomState` and the family draws move from `src/core/simulationDraws.ts` and `simulationFamilies.ts`
into the engine (the engine must not import src/core; src/core already imports the engine's mt19937).
The move is code-only: `simulate` keeps calling the same functions. Proof: the old files run beside the
moved ones over generated seeds, families and parameters, whole results compared; the existing simulate
tests stay green.

## Ground truth

- numpy 2.5.2 RandomState draws, element for element (generated fixture).
- scipy 1.18.1 Sobol and Halton, exact. Sobol's direction numbers are built from scipy's own `poly` and
  `vinit` tables (embedded for the supported dimensions) as scipy's `_initialize_v` builds them; the
  fixture also pins the direction numbers.
- LHS: scipy's LatinHypercube draws from numpy's Generator (PCG64), which the engine does not have.
  LHS is pinned state-exact against a stated numpy recipe on RandomState instead (a permutation per
  dimension, then the jitter), and statistically (one point per stratum per dimension).

## Errors

Unknown family, params of the wrong count or not numbers: `#VALUE!`. Parameters numpy refuses (sd < 0,
low > high, mode outside, shape ≤ 0 where numpy needs > 0): `#NUM!`. n below 1, d below 1, or above the
caps: `#NUM!`.
