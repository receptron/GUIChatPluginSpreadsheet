# Tornado property seed 25760, and the solver tests' wall clock (#1574)

## Tornado: the property's tolerance was wrong

`tests/core/test_tornadoProperties.ts` fails for seed 25760: a linear model whose terms (about 2·10⁷) nearly cancel to results of about 10³. The engine evaluates the model exactly as IEEE doubles summed left to right do. Excel computes in the same doubles, so the swing's error is the rounding of a sum whose terms are 10⁴ times larger than its result. The property scaled its tolerance by the results' size, not by the terms'.

Fix the property: scale the tolerance by the largest of the two results and the sum of the terms' magnitudes. The engine is unchanged.

## solveCells: a wall-clock limit in tests

The "5000 ms limit" is the solver's own `SOLVE_LIMITS.timeMs`, read from `Date.now`. On a loaded machine a solve can run past it and answer "stopped at its limit", so the test's assertion fails. Measured per solve: the slowest nonlinear reference cases take about a second and read the clock at most a few hundred to a thousand times.

Fix the tests, not the limit: the solver tests pass a clock that ticks once per read (`tests/core/solverClock.ts`), so the limit is a fixed amount of solver work. A test pins every reference case's reads to half the limit, so growing solver work fails visibly rather than at random. The production limit is unchanged.

## Verification

- Seed 25760, and a wide seed sweep of the linear property under the old and new tolerances.
- The new tolerance still fails a swing perturbed by a relative 1e-9.
- The solver tests pass with the work clock; the reads they make are measured against the limit.
