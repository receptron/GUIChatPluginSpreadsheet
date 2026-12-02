# Fix #474: the elapsed-unit property misses a day carried by rounding

## Problem

`tests/engine/test_fractionalSeconds.ts`, "an elapsed unit agrees with the time of day beside it", fails now and then: `FRACTION_SEED=533815` gives `537061.999994213 as 12889488:00:00 beside 0:00:00`.

## Cause

The engine is right: the serial's time rounds up to midnight, so the clock shows `0:00:00` and `[h]` counts 537062 days. The property's expected value adds the clock to `days`, the day *before* rounding, so it is a day short whenever the rounding carries over midnight.

## Fix

The expected value uses the day the clock belongs to: `days`, or `days + 1` when the clock has wrapped past midnight (the clock reads less than half a day before the unrounded time of day). The property stays as strict: the elapsed time must still equal that day plus the clock, to within half the last digit.

Pin seed 533815's serial as a fixed case at every precision.

## Verification

- The fixed seed fails before and passes after.
- The generated test passes over many seeds.
- format, lint, typecheck, build, test, test:engine, test:fixtures.
