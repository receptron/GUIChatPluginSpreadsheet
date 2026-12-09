# Fix: TZ.CONVERT generated test fails near a clock change (#1275)

Part of #680.

## Observed

`tests/engine/test_isoTimestampsAndTimeZones.ts`, "moving a time to another zone and back gives it
again, away from clock changes", fails for some seeds with "offset difference" (seeds named in #1275).

## Root cause

Every failing draw is an instant inside the hour a source zone repeats when clocks go back. The test
turns that instant into a wall time, and a repeated wall time names two instants. `TZ.CONVERT` takes the
earlier one, as documented in `zoneConversion.ts` (Temporal `"compatible"`, Python zoneinfo `fold=0`).
The test's last assertion compared against the offsets at the drawn instant, which may be the later
one. The round-trip assertion was guarded against this; the offset assertion was not.

Ground truth: Python zoneinfo (`fold=0`) and `Intl.DateTimeFormat` agree with the engine for both
seeds. A generated comparison of the engine with zoneinfo, concentrated around every transition of
the test's zones, found no difference.

## Change

- Test only: the offset-difference assertion runs only when the source zone's offset is the same a
  day either side of the drawn instant (the wall time then names that instant alone). A change in the
  target zone does not affect it and stays covered.
- Pin the two seeds' cases as fixed TZ.CONVERT answers taken from zoneinfo.
- No engine change.
