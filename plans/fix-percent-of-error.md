# fix: a % after an error value (#383)

## Problem

`percentAsDivision` divides the operand written right before `%`, found as a run of name characters. An error value's `#`, `/` and `!` are not all name characters, so `=#NUM!%` became `#(NUM!/100)` and came back as broken text; `=#N/A%` was `#VALUE!` and `=#DIV/0!%` `#ERROR!`.

## Fix

- `errorLiterals.ts`: `errorStartBefore(text)`, where the error value that ends `text` starts.
- `percentOperator.ts`: `percentOperandStart` takes that error whole before any other reading.

## Tests

`tests/engine/test_percentOfError.ts`: every error value with `%`, alone, inside arithmetic and with a leading minus; `%` after a number, a reference and a cell holding an error unchanged.

Differential (old vs new `percentAsDivision` over generated formulas): every difference has an error value right before the `%`.
