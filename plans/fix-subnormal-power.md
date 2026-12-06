# fix: integer powers and PRODUCT flush a subnormal result like a multiply loop (#733, part of #680 row 9)

## What Excel does (formulon `subnormal_flush`, `subnormal_flush_ops`)

- An integer power is taken as a loop of `*`, each of which flushes a subnormal result to 0
  (`(2^-530)^2`, `(2^-354)^3`, `0.5^1023` are 0; `0.5^1022` is kept).
- A negative integer exponent raises the base to the magnitude first and then takes the
  reciprocal: `(1E-160)^-2` squares to a subnormal, flushed to 0, so the reciprocal is `#DIV/0!`
  (not `#NUM!`); `2^-1023` is 1/2^1023, a subnormal quotient, so 0.
- The loop is used only for an exponent magnitude below 2^32-1; from there Excel keeps a
  subnormal, as it does for a non-integer exponent.
- PRODUCT folds its numbers with the same flushing `*`, starting from the first number
  (`PRODUCT(EXP(-720))` alone keeps the subnormal).

## Why the value stays Math.pow

The loop's rounding is not wanted: `(1-2^-30)^(2^31)` in Excel is further from the exact value
than Math.pow. For a positive integer exponent every loop intermediate is at least as large in
magnitude as the result when |base| < 1 (and grows with it when |base| > 1), so the loop flushes
exactly when the result itself is subnormal. The rule therefore answers Math.pow's value, flushed,
and decides `#DIV/0!` from the flushed magnitude power.

## Change

- `src/engine/subnormalPower.ts` (pure): whether an exponent takes the loop, and the power by it.
- `src/engine/math-ops.ts` `power()` routes loop exponents through it (`^`, POWER and SERIESSUM all
  use `power()`); the odd-root branch and non-integer exponents are untouched.
- `src/engine/functions/more-mathematical.ts` PRODUCT folds with `flushedSubnormal`.

## Verification

- Census over the goldens, old vs new: newly matching cases, none newly failing.
- Differential over generated (base, exponent) pairs and PRODUCT argument lists, old vs new: every
  changed answer is an integer exponent below the limit with a subnormal (or zero) loop result, or
  a PRODUCT with a subnormal step. Generator and property kept as a permanent test.

## Left out

Non-integer negative exponents (`2^-1060.5` is 0 in Excel; the engine keeps the subnormal, which
passes only by tolerance), DPRODUCT, and the per-product flushes of SUMPRODUCT, SUMSQ, MMULT,
SUMXMY2 and DEVSQ.
