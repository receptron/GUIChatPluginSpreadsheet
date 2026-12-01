# A function answer that overflows is #NUM! (#408)

## Problem

A function whose JavaScript arithmetic overflows (`SUM(1E308,1E308)`) or has no answer (`NaN`) hands `Infinity` or `NaN` to the cell. Excel answers `#NUM!`. Inside a larger formula the value is written back as the text `Infinity` and read as an undefined name (`#NAME?`).

## Approach

- `src/engine/finiteAnswer.ts`: a pure function turning each non-finite number of a function's answer, one value or a table, into `#NUM!`.
- `evaluator.ts`: every function call's answer goes through it, where the handler returns. One place covers every function, nested calls and spilled tables.
- Operators are a separate path (`=1E300*1E300` is `#DIV/0!` there) and a separate PR.

## Verification

- Run every registered function over arguments near the largest number on main and on the branch: the only changes are non-finite numbers becoming `#NUM!`, and the branch leaves none.
- `tests/engine/test_finiteAnswer.ts`: the pure function both ways, the reported formulas, and a generated check that no function answer reaching a cell is non-finite.
