# fix: pairScale shifts answers back with the shared timesPowerOfTwo, rounded once (#1416)

## Problem

`src/engine/functions/pairScale.ts` had its own `timesPowerOfTwo`, multiplying by 2^±1000 first and then by
the rest. When the first product already lands in the subnormal numbers it is rounded there and rounded again
by the next multiplication, the defect #1391 fixed in `scaledNumber.ts`.

## Reproduced

Through SLOPE, on main: y near 2^-600 and x near 2^400, nearly flat, so pairScale scales both near 1, the
slope of the scaled data is small, and the shift back passes 2^-1000. SLOPE then answers a subnormal number
one unit off the single rounding of its own scaled slope. Against the exact slope (Python `fractions`), the
single rounding is the nearer in all but cases where the scaled slope's own rounding decides.

## Fix

Delete pairScale's copy and its step constant; every importer takes `timesPowerOfTwo` from `scaledNumber.ts`,
which brings the value exactly near its final exponent and applies the last power once. One implementation,
held to the exact oracle in `tests/engine/exactDyadic.ts`.

## Verification

- Old copy (verbatim, in a scratch harness) against the shared function over generated (value, exponent)
  pairs aimed at the subnormal numbers and the top of the range, specials included: every changed answer is
  subnormal, the old one off the oracle and the new one on it.
- SLOPE through the formula path, pinned and generated, against the scaled slope shifted by the oracle.
