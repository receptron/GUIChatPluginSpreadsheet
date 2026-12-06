# fix: a negative base with an exponent that is 1/odd answers the odd root (#723)

Part of #680 ("Not grouped yet" row, POWER of a negative base).

## Rule

Excel's recorded answers (formulon `power_negative_base`, `arithmetic_cancellation`, `math`; IronCalc `POWER`):

- A negative base `x` with a non-integer exponent `y` answers `-(|x|^y)` when `1/y`, rounded to 15 significant
  digits, is an odd integer. The exponent is used as written, not snapped to `1/n`: `(-8)^0.333333333333333` is
  Excel's -1.9999999999999984.
- Every other non-integer exponent of a negative base stays `#NUM!`.
- SERIESSUM does not take the odd root: a term whose power of a negative `x` is not whole adds nothing.

## Design

- `src/engine/oddRoot.ts` (pure): `isOddRootExponent(y)` and `oddRootPower(x, y)`.
- `power` in `math-ops.ts` answers the odd root instead of `#NUM!` when the rule holds; POWER, the `^` operator
  and the arithmetic-order evaluator all go through it.
- `seriesSum` answers 0 for a term whose power has no real value before asking `power`.

## Precision

`Math.pow(|x|, y)` checked against mpmath (300-bit) on every recorded case: within half an ulp of `|x|^y`.
Excel's last-place differences there (largest for `(-1E300)^(1/3)`) are not copied.

## Verification

- Recorded cases: a census of every golden holding `^`, POWER or a BIT function, old engine against new.
- Differential over generated (base, exponent) pairs, old `power` against new: every changed answer is a negative
  base with an odd-root exponent and equals `-(|x|^y)`. Generator and property kept as a test.
