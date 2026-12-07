# fix: negative fractional power whose magnitude overflows is 0; caret test reference flushes products

Issue #953 (part of #680).

## Finding

- The reported seed (`CARET_SEED=305986`) fails because the test's reference evaluator keeps a subnormal
  product; Excel flushes it (formulon `subnormal_flush`), so the engine's `#DIV/0!` is Excel's answer.
- Real engine defect: `base^exponent` with a negative non-integer exponent whose magnitude power
  `base^|exponent|` overflows is 0 in Excel (formulon `subnormal_flush_ops`
  `pow_negative_overflowing_magnitude_is_zero`, Mac en-US / Mac ja-JP / Win ja-JP). The engine keeps the
  subnormal, so a division by it overflows to `#NUM!` instead of Excel's `#DIV/0!`.

## Change

1. `src/engine/subnormalPower.ts`: a pure `reciprocalPower(base, exponent)` for exponents outside the
   multiply loop — 0 when the exponent is negative and `base^|exponent|` overflows to an infinity, else
   `Math.pow` (NaN passes through).
   `power` in `math-ops.ts` routes the non-loop branch through it.
2. Unit tests for the rule in both directions (overflowing / finite magnitude, positive exponent,
   integer exponents untouched, NaN/Infinity inputs).
3. `tests/engine/test_caretPrecedence.ts`: the reference evaluator flushes `*` and `/` subnormal
   results and takes the same power rule — only the zero decision, keeping Math.pow's value, since a
   reciprocal's last bits make cancelling expressions such as `(2^-0.5)^-4-4` disagree.

## Verification

- Census old vs new over every golden whose formula touches `^` or POWER (formulon Mac en-US, Mac ja-JP,
  Win ja-JP, IronCalc): no case stops matching.
- Old-vs-new differential of `power` over generated inputs; every changed answer is a negative
  non-integer exponent with an overflowing magnitude power, and the new answer is 0.
- `test_caretPrecedence` over a seed range before and after.

## Out of scope (no recorded answer)

- A negative fractional exponent whose magnitude power underflows to 0 stays `#NUM!`.
- A finite magnitude power whose reciprocal is subnormal keeps the subnormal.
