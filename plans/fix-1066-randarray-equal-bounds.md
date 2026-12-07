# RANDARRAY: min equal to max is allowed (#1066)

Part of #680.

## Recorded behaviour (Mac ja-JP, dynamic_array.golden.json)

`RANDARRAY(2,,1,1)` is {1;1}, `RANDARRAY(,2,1,1)` {1,1}, and `RANDARRAY(1,1,5,,TRUE)` (max 1 below min 5) is #VALUE!.
The engine refused `min >= max`, following Microsoft's documentation; the recording shows only `max < min` is refused.

## Change

`randomTable` (`src/engine/functions/random-math.ts`, already pure) refuses `min > max`. With equal bounds every
element is min: a decimal draw adds `uniform × 0`, a whole draw `floor(uniform × 1)`.

## Decisions (unrecorded, the recommended option)

- Equal bounds with whole_number TRUE need whole bounds as before (`RANDARRAY(1,1,1.5,1.5,TRUE)` stays #VALUE!).

## Proof

Unit tests both ways, the recorded cases as a fixture, a generated property over sizes and bounds (seed printed),
old/new differential over generated calls (only equal bounds may change), mutation checks, census before and after.
