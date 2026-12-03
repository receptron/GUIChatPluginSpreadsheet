# A LET or LAMBDA name that is not allowed answers #NAME? (#531)

## Problem

A name Excel does not allow as a LET name or a LAMBDA parameter answers a different error depending on where it is written:

| formula | main |
|---|---|
| `=LET(r,3,r)` | `#NAME?` |
| `=LAMBDA(r,r)(3)` | `#CALC!` |
| `=LAMBDA(r,r)` | `#CALC!` |
| `=BYROW({1,2;3,4},LAMBDA(r,SUM(r)))` | `#VALUE!` |
| `=MAKEARRAY(2,2,LAMBDA(r,c,r+c))` | `#VALUE!` |
| `=GROUPBY({1;2},{3;4},LAMBDA(r,SUM(r)))` | `#VALUE!` |
| `=LET(R1C1,3,R1C1)` | `3` |

An agent that writes `r` or `c` (common names for a row and a column) gets no hint that the name is the problem.

## Rule

One pure function, `isValidName` in `src/engine/boundNames.ts`, decides whether a name may be bound. Every binder routes through it: LET, a LAMBDA called directly, a LAMBDA bound to a LET name, and a LAMBDA given to MAP, BYROW, BYCOL, REDUCE, SCAN, MAKEARRAY, GROUPBY, PIVOTBY and the other functions that take one.

A LAMBDA with a parameter that is not allowed is `#NAME?` wherever it is evaluated, before its argument count is checked. A LET that binds such a LAMBDA to a name is `#NAME?`, as a LET with a name that is not allowed is. `LAMBDA` given by name (`MAKEARRAY(2,2,LAMBDA)`) is given values as its parameters, so it is `#NAME?` too (it was `#CALC!`).

What the rule rejects:

- Documented (Microsoft, *Names in formulas* and LET/LAMBDA): a name must start with a letter (`_` kept as today); it holds letters, digits, `_` and `.`; it cannot be a cell reference, "such as Z$100 or R1C1"; `R` and `C` are not allowed.
- Inferred from "cannot be a cell reference" in R1C1 notation: `RC`, `R1`, `C1`, `R1C`, `RC1` and `R1C1`, i.e. `R` and `C` with or without row and column numbers.
- Kept as today: TRUE and FALSE, and the engine's own calls.

## Left out

- A column past XFD (`XFE1`) or a row past 1048576 is rejected as a cell reference today, though Excel allows such a name. Narrowing that would make rejected names valid; not this change.
- A name over 255 characters, and a name equal to a function's name: Microsoft's LET page does not forbid the latter; both kept as today.

## Verification

- `tests/engine/test_invalidBoundNames.ts`: the table above, and a generated property over names × binders: an invalid name answers `#NAME?` in every binder; a valid name answers as the same formula with the name renamed to a known-valid one.
- Main against the branch over generated formulas: only formulas with an invalid name change, and each change is to `#NAME?`.
