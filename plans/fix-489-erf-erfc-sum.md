# Fix #489: erf + erfc misses 1 for some seeds

## Problem

The generated check `erf is odd, and erf + erfc is 1` (#476) fails for some seeds, e.g. 579474 at x = −1.0273575084283948.

## Cause (measured against mpmath)

- Both the engine and the property's tolerance are at fault.
- **Engine:** erf below |x| = 1.25 summed the alternating Taylor series. Its terms cancel near |x| = 1, losing several units in the last place. erfc below 0.75 is 1 minus that series, which loses more.
- **Property:** a fixed `2·EPSILON` does not follow the terms' sizes. erfc lies in (1, 2) for x < 0, so its own rounding is already up to half of that.

## Fix

- `erf`: use the series whose terms are all positive (A&S 7.1.6), 2x/√π·e^(−x²)·Σ(2x²)ⁿ/(1·3·…·(2n+1)), nested from the last term.
- Use it only below 0.75, the point where erfc's continued fraction takes over. From there erf is 1 − erfc, which is small and accurate.
- Property: each term within the measured accuracy of its own size, plus the rounding of their sum.

## Tests

- Fixed points where the old series lost the most, checked in units in the last place against mpmath. These fail with the old engine.
- Seed 579474's x is pinned with the original `2·EPSILON` bound.
- The generated property is scanned over many seeds.
