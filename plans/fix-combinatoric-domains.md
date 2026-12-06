# COMBIN, COMBINA, PERMUT and PERMUTATIONA domains follow Excel

Part of #752 (census row 7 of #680).

## Problem

Excel's recorded answers differ from the engine's in three places:

- COMBINA refuses k past n (`=COMBINA(3,5)` is `#NUM!`), where Excel answers COMBIN(n+k−1,k) for any k ≥ 0 (21).
- PERMUTATIONA refuses n = 0 with k > 0, where Excel answers 0^k = 0 (a blank first argument too).
- A count n at or past 2^31−1 is a number in the engine (`=COMBIN(2147483647,0)` is 1, `=PERMUT(1E+15,2)` a large number); Excel reads it as a 32-bit integer and answers `#NUM!`. For COMBINA the bound applies to n+k−1 as well (`=COMBINA(2147483646,2)` is `#NUM!`).

## Approach

`integer-math.ts`:
- one rule, `isCountable`, for a truncated count: at least 0 and below 2^31−1. COMBIN and PERMUT read n through it; COMBINA reads n through it and passes n+k−1 to COMBIN, which reads it again.
- COMBINA checks only that n is countable and k ≥ 0; k = 0 is 1, otherwise COMBIN(n+k−1,k), which is `#NUM!` for n = 0 because k then passes n+k−1.
- `exactPower`: n^k for whole n and k, exact in BigInt before one rounding, as COMBIN is. `n ** k` is off by one unit in the last place for some arguments; the exact value is the reference.

`gamma-range-math.ts`: PERMUTATIONA reads n through `isCountable`, refuses only a negative k, and answers `exactPower(n, k)`.

MULTINOMIAL keeps its rules: no recorded answer shows a bound for it.

## Verification

- Census over every golden that names these functions, old engine against new: the cases above newly match, none that matched fails.
- Old against new over generated (n, k): every changed answer is one of the rules above, or a PERMUTATIONA value moved to the exact one.
- Tests: the recorded formulas; COMBINA(n,k) = COMBIN(n+k−1,k) for all generated n ≥ 0, k ≥ 0; PERMUTATIONA equals the exact BigInt power rounded once.
