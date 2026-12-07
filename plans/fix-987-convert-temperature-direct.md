# fix: CONVERT temperature pairs that need no Celsius round trip (#987)

Part of #680 (candidate from earlier census work).

## Defect

Every temperature conversion goes through Celsius. Where the offsets cancel in exact arithmetic, the
round trip leaves a rounding error that neither Excel nor the exact value has:

- `=CONVERT(1,"kK","Rank")` is `1.8000000000000682`; Excel records `1.8` (formulon
  `convert_exact_temp_prefixed_k_to_rankine`, Mac en-US, Mac ja-JP, Win ja-JP).
- `=CONVERT(0.001,"K","K")` is not `0.001`; `=CONVERT(2,"F","F")` is not `2`.

## Rule

Two scales convert directly, without Celsius, when no offset is needed or only one is:

- a scale to itself: the value unchanged, apart from kelvin's prefix on both sides;
- kelvin and Rankine (both start at absolute zero): the factor 1.8 only;
- Fahrenheit and Rankine (the same degree size): the offset 459.67 only.

Every other pair keeps the Celsius route. Kelvin's prefix stays dropped against Rankine and Réaumur, as
#885 recorded.

## Why only these pairs

formulon models one formula per pair. Measured against the exact value (rational arithmetic over the
decimal constants, generated values), its formulas are closer for the three kinds above in nearly every
changed case. For the other pairs (C→Rank, Rank→C, F↔Reau, Rank↔Reau, Reau→F) the Celsius route is as
close or closer about as often, so copying them would trade one rounding for another.

## Change

- `src/engine/directTemperature.ts`: the pure rule, the direct answer for a pair of scales or undefined.
- `unitConversion.ts`: `convertTemperature` asks the rule first.

## Proof

- Census old vs new over every golden calling CONVERT (Mac en-US, Mac ja-JP, Win ja-JP, IronCalc): none lost.
- Old/new differential over generated values and every pair of temperature names: each changed answer is
  one of the three direct pairs. The direct answer is within a few roundings of the exact value (away from a
  cancellation near absolute zero), where the Celsius route was off by many roundings; in a small share of changed answers the old route happened to land
  one rounding closer.
- Permanent tests: the rule's pairs in both directions, the recorded answers exactly, and a seeded property
  (a scale to itself is exact, kelvin to Rankine and back within a rounding). test_convert's recorded
  tolerance is tightened so it no longer hides the kK→Rank error.
