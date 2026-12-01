# fix: text on the left of arithmetic fails before the right side's error (#402)

## Problem

The generated check in `tests/engine/test_errorOrder.ts` failed on main for some seeds, and so turned unrelated PRs' CI red.

- **Seeds 956045 and 25844:** `="a"-A3/0`. The engine answered `#VALUE!`; the model answered `#DIV/0!`.
- **Seed 490747:** `(-2)^3125` overflows. The engine answered `#NUM!`; the model gave -Infinity and then took a later error.

## Which side is wrong

Excel reads an operator's left side as a number before it looks at the right, so `="a"-1/0` is `#VALUE!`, and an overflow is `#NUM!`. The model was wrong in both.

The engine was right for `="a"-A3/0` only by accident: the text check runs after the division. It was wrong where the right side is an error operand, `="a"-NA()` and `=A4-NA()` with A4 text. There the error order skipped literals and never asked whether arithmetic could read a left operand as a number.

## Fix

- **`errorOrder.ts`:** a left operand also fails when it is text that is not a number and the operator after it is arithmetic (`+ - * / ^`). `&` and comparisons take text. Literals are read from their own text. Whether a text is a number is injected (`OperandReader.isNumberText`), using the same reading arithmetic uses: a number or a date.
- **The model in the test:**
  - It reads the left side as a number before the right.
  - A non-finite result is `#NUM!`.
  - The seeds that failed are pinned.

## Tests

- Unit cases for `errorAnsweredAt` with text on the left of `-`, `*`, `&` and `=`.
- Formula cases.
- The pinned seeds, and a sweep over many seeds.
