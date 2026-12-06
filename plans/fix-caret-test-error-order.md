# fix: caret precedence test models Excel's operator errors (#737)

## Problem

`tests/engine/test_caretPrecedence.ts` checks generated `^` expressions against a reference evaluator.
The reference divides with JavaScript `/`, so a division by zero becomes ±Infinity and a later power
reports `#NUM!`; Excel answers `#DIV/0!` (left operand first, first error met wins). The test also runs
only the `caretToPow` translation as JavaScript, which cannot answer `#DIV/0!` for a division — the
engine's `arithmeticOrder.ts` pass does.

The default seed is time based, so CI fails on such seeds at random.

## Change (test only)

1. Reference evaluator: each of `+ - * /` answers as Excel does — a zero divisor is `#DIV/0!`, a
   non-finite result `#NUM!`; errors propagate left operand first (the first throw wins).
2. The reference reports whether its error came from a power or another operator. Power errors and
   numbers stay checked on the translation; an error from another operator is checked through the
   full engine (`SpreadsheetEngine.calculate`), which is the layer that answers it.

## Verification

- Seeds 0..499 before and after (`seeds.sh` in the session scratchpad): failing seeds before, none after.
- The usual checks (format, lint, build, typecheck, test, test:engine, quality).
