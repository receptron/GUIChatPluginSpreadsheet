# fix: TRUE / FALSE beside an arithmetic operator read as 1 / 0 everywhere (#729)

Found during #680.

## Problem

A boolean literal reaches arithmetic as the word `true` / `false`. It became a number only through
`booleansAsNumbers`, applied to the whole leftover expression and skipped when that held a quote, so
a comparison side or a `&` operand kept the word: `=FALSE/FALSE<>"x"` was `#NAME?`, `=TRUE+TRUE>TRUE`
compared 2 with 1 instead of a number with a logical, `=0/-FALSE&3` joined `NaN`.

## Rule

Excel: an operand of `+ - * / ^` or unary minus that is a logical value is 1 / 0. Beside `&` or a
comparison it stays logical.

## Change

- `booleanOperandsAsNumbers(expr)` (pure, `logicalLiterals.ts`): each bare `true` / `false` outside
  quotes that stands beside an arithmetic operator, or in brackets holding only it, is written as
  `(1)` / `(0)`. Uses the same "beside arithmetic" test text literals use (`textArithmetic.ts`).
- The evaluator applies it right after text operands are read as numbers, before comparisons and
  joins are split, so every later reader sees numbers.

## Verification

- Unit tests of the pure rule, both directions (words beside `&` / comparisons / in quotes / longer
  names left alone).
- Generated expressions (TRUE/FALSE in any case, numbers, text, `#N/A`, every arithmetic and comparison
  operator, `&`, brackets, unary minus, IF / AND / NOT / N) against a reference written from Excel's
  rules; old vs new engine differential with every changed answer explained.
- Census over recorded Excel goldens: no case that matched before stops matching.
