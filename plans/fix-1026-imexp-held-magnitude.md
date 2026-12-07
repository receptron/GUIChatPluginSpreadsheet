# IMEXP past the overflow point (#1026)

Part of #680, row 22 of the census ranking.

## Problem

`=IMEXP("1e3+1i")` answers `#NUM!`. Excel answers `9.71297746009434E+307+1.51270661257499E+308i` (`im_rules_exp_clamped_magnitude`). That is the largest double times cos 1 and sin 1.

## Rule (recommended option)

Recorded cases:
- `IMEXP("1000")` is `#NUM!`.
- `IMEXP("1e10+1e10i")` is `#NUM!`.

The rule:
- For z with an imaginary part, e^re past the largest double is held at it, then multiplied by cos and sin.
- For a real z, an overflow stays `#NUM!`.
- Below the overflow point nothing changes.

## Change

- `heldExpTimes(x, factor, held)` in `src/engine/functions/complex-math.ts`, used by `exp`.
- `IMEXP(COMPLEX(710,π/4))` was pinned to the exact e^z (mpmath) in `test_complexFunctions.ts`. It now follows the recorded hold, and the case moves to the new test.
- IMSINH, IMCOSH, IMSIN and IMCOS have no recorded overflow case, so they are unchanged.

## Verification

- Census, old vs new, over the IM* and COMPLEX goldens.
- Differential of `exp` over generated numbers.
- Generated test with `IMEXP_HELD_SEED`.
- Mutation checks.
