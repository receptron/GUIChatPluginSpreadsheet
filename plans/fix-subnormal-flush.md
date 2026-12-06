# fix: multiply, divide and % flush a subnormal result to zero (#725, part of #680 row 9)

## Where Excel flushes

The recorded answers (formulon `subnormal_flush`, `subnormal_flush_ops`) show the flush happens
per operator, not when a value is stored or shown:

- `*` and `/` turn a result below the smallest normal number (2^-1022) into 0, also inside a larger
  formula (`SQRT(ABS(EXP(-720)*1))` is 0), while a product that comes back normal is kept
  (`EXP(-720)*2^60`).
- `+`, `-`, EXP and SUM keep a subnormal; `EXP(-744)` is stored as `1E-323`.
- Postfix `%` divides by 100 and flushes like `/`.

So a flush at the cell result would be wrong; it belongs in the two operators.

## Change

- `src/engine/subnormalFlush.ts` — pure rule: a value below the smallest normal number is 0.
- `src/engine/arithmeticOrder.ts` already reads the expression handed to JavaScript operator by
  operator (for the error it fails with). It now also answers the number, with `*` and `/`
  flushed, through a new `arithmeticOutcome`; `arithmeticError` is kept on top of it.
- `src/engine/evaluator.ts` `evalValidatedExpression` answers that number when the expression is
  one `arithmeticOutcome` reads; any other expression keeps the JavaScript result.
- `%` is already rewritten to a division by 100, so it follows.

## Verification

- Census over every golden, old tree vs new: the recorded cases that newly match, and none that
  matched before failing.
- Differential over generated arithmetic expressions: old evaluator vs new; every changed answer
  must be one where a `*` or `/` produced a subnormal.
- The demo in a real browser (every arithmetic formula passes through this path).

## Left out (costed in the PR)

Integer powers by a flushing multiply loop, PRODUCT / AVERAGE / SUMPRODUCT / SUMSQ steps,
SIGN / IF / NOT / TEXT sections reading a positive value below 2^-1026 as zero, MOD, TEXT
scientific formats, BESSELK recurrence.
