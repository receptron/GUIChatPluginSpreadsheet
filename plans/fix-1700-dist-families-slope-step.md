# fix: the density-slope property in test_distFamilies (#1700)

## Symptom

`tests/engine/test_distFamilies.ts`, "keeps ppf(cdf(x)) = x, cdf + sf = 1 and the density the CDF's slope", fails for some clock seeds (`DIST_FAMILIES_SEED=299148`, `260953`), on `lognorm` with x just above loc. Only the slope check fails; the round trip and cdf + sf hold.

## Root cause: the property, not the engine

1. **Divided by a step it did not take.** The check compares the pdf with `(cdf(x + h) − cdf(x − h)) / (2h)`. Near the support's lower end h shrinks with the distance to it until it is a few hundred ulps of x; `x + h` and `x − h` then round to neighbouring doubles of x, and the step actually spanned differs from `2h` by more than the slope tolerance allows.
2. **Differenced across laplace's corner.** A sweep with (1) fixed turned up a rarer case close to the limit: laplace with x within the step of loc, where its density has a corner. A central difference across a corner averages the two one-sided slopes and matches neither, and shrinking the step towards the corner instead trades that for cancellation in a CDF near one half.

The engine is right: scipy 1.18.1 gives the same pdf and cdf at both failing points to the last digits, and scipy's own CDF fails the same property divided by `2h` while matching the pdf when divided by the step actually taken.

## Fix (test only)

- `cdfSlope` divides by `hi − lo`, the step the doubles span.
- `CORNERS` lists the standardised points inside a support where the density has a corner (laplace's 0); a difference that would reach one is not compared, since the density is no derivative there.
- The generator, the tolerances and `DIST_FAMILIES_SEED` stay as they are.
- A deterministic test pins both rules at the recorded points (seed 299148's lognorm against scipy's pdf, seed 652's laplace) in both directions.

## Verification

- Both recorded seeds and seed 652 pass; reverting either rule fails the new tests.
- A seed sweep over the generator (the probe mirrors the test) fails the old property on a steady share of seeds and the new one on none, with the worst slope error far inside the tolerance and the corner skip rare.
