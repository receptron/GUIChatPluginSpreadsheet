# fix: `^` answers POWER's errors (#215)

`evalValidatedExpression` read only the finished result, so every non-finite number became
#DIV/0!: `(-2)^0.5` and `10^400` gave #DIV/0! where Excel (and this engine's POWER) gives
#NUM!, `0^0` gave 1, and a NaN inside a comparison (`(-2)^0.5>1`) was just FALSE.

- `caretToPow` (translateFormula.ts) writes each `^` as `__pow(base)(exponent)` instead of
  `**`. The chain structure (signs bind tighter, left to right) is unchanged.
- `powerOperator` (powerOperator.ts) is bound to that name when the expression runs. It
  applies `power()` from math-ops.ts and throws the error where the power is taken, so the
  error holds wherever the power stands. Curried, so the allowlists need not admit a comma.
- The allowlists (`isSafeArithmetic`, `isSafeComparison`, `isSafeConcatExpression`) look at
  the expression with the call name taken out (`withoutPowerCalls`).
- `evalValidatedExpression` lets a thrown formula error through instead of #ERROR!.

Left as it was: a formula the evaluator cannot run still comes back as its internal text, which
now spells a power as `__pow(…)(…)` instead of `**`.

Verification: `tests/engine/test_powerOperator.ts`; the reference evaluator in
`test_caretPrecedence.ts` now follows Excel's power errors. Old and new engines were run side by
side over generated formulas (seeded, mixing `^` with cells, text, logical values, `&`,
comparisons and functions): every difference is a power with no real, finite answer now
answering its error, or the internal text of an unrunnable formula spelling the power
differently. No error became a value.
