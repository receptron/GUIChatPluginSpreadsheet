# fix: IF / AND / OR / NOT answer an error among their values (#208)

`coerceToBoolean` reads an error as true (pinned, for its other callers), and IF / AND / OR / NOT
never looked for one first, so `=IF(A1,"a","b")` over a `#DIV/0!` cell answered "a" and
`=AND(A1,TRUE)` TRUE. Excel answers the error.

- `logicalValues.ts`: `allTrue` / `anyTrue` / `negated` answer the first error among the values,
  else what `coerceToBoolean` reads. IF returns its condition's error.
- AND / OR now read every argument (Excel does not stop at the first FALSE / TRUE), so a range
  argument is read the Excel way: its numbers, logical values and errors, skipping text and
  blanks; ranges with nothing to read are #VALUE!. Before, a range argument was one #VALUE!,
  read as true — or skipped when an earlier argument decided the answer.

Out of scope: a multi-cell range as IF's condition or NOT's argument is #VALUE! (it was read as
true); Excel 365 would spill one answer per cell.

Verification: tests/engine/test_logicalErrors.ts (fails on main). Old vs new run over generated
IF / AND / OR / NOT formulas: every difference involves an error value or a range argument.
