# ANOVA.RM's generated property on a grid with no residual (#1694)

## Problem

`tests/engine/test_repeatedMeasures.ts` checks, over random subjects × levels grids of tenths, that ANOVA.RM's F equals ANOVA2's Columns F to a relative 1e-9, and that shifting a subject leaves it unchanged. `REPEATED_MEASURES_SEED=32252` draws `[[1.1, -1.8], [14.8, 11.9]]`, whose rows differ by the same 2.9 at each level. The grid is exactly additive, so the subject × level residual is 0 in exact arithmetic and only rounding in doubles. Both F values are then an effect divided by rounding noise, and the two noises differ.

## Root cause: the property, not the engine

- statsmodels 0.15.0 `AnovaRM` on the same grid also answers an F of the same huge order, a third value again. With a residual of exactly 0 in doubles it answers inf; the engine answers `#DIV/0!` (its documented error-mean-square rule), and ANOVA2 does too.
- So the engine follows the ground truth's behaviour. On an additive grid F is undefined, and any two implementations give unrelated huge numbers. Comparing them to 1e-9 cannot hold.

## Approach

Test only. The property recognises an exactly additive grid in integers (the values are tenths: `v[s][l] − v[s][0] − v[0][l] + v[0][0] = 0` in tenths) and asks there that ANOVA.RM, ANOVA2 and the shifted ANOVA.RM all answer an unbounded F (an error, or F beyond a bound no real effect reaches at these sizes). Every other grid is compared as before. A fixed case pins the reported grid and an exactly zero residual.

## Verification

- Seed sweep with the old and new property side by side: the old one fails on the seeds that draw an additive grid, the new one on none, and the worst relative difference over compared grids stays under the 1e-9 tolerance.
- The fixed cases fail against the old property's comparison.
