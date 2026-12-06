# Fix #644: arithmetic that comes to zero answers 0, not -0

## Rule

Excel has no observable negative zero: formulon's `tests_as_zero` reads -0 as zero for sign tests, truthiness
and format sections, and its number formatter prints it `0`. JavaScript's `-0` reached `Intl.NumberFormat`,
which writes `-0`, in the selection status line.

## Scope

Every number the arithmetic evaluator answers (`evalValidatedExpression`): negation (`=-A1` with A1 blank,
`=-0`, `=-(1-1)`) and the products and quotients that give -0 (`=0*-1`). This is wider than the issue's first
scope (negation only) because no Excel result can tell the two zeros apart, and the arithmetic exit point is one place.
Left out: a function's own result (`=ROUND(-0.1,0)`), which does not pass through that exit.

## Change

- `negativeZero.ts` (new, pure): `withoutNegativeZero`.
- `evaluator.ts`: `evalValidatedExpression` returns its number through it.

## Verification

- `tests/engine/test_negativeZero.ts`: the rule both ways, and formula answers.
- Old/new differential over generated operator formulas, with `-0`, `0*-1` and `ROUND(-0.1,0)` among the
  atoms: every differing formula answered -0 before and 0 now; the -0 left comes only from `ROUND`.
