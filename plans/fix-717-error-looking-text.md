# fix: text that spells an error code is text, not that error (#717)

Found during #680 (row 23).

## Goal

`="#N/A"-#NULL!` answers `#VALUE!`, as in Excel: the quoted `"#N/A"` is text, arithmetic over text that is not a number fails with `#VALUE!`, and the left operand is read first. Today it answers `#N/A`.

## Cause

Two places read a value as an error with `errorCodeOf`, which also accepts a plain string that spells a code:

- `errorOrder.ts` (`failureOf`), reading the operands to the left of an error.
- `evaluator.ts`, the cell-reference substitution (`erroredRefs`), so a formula cell answering the text `"#N/A"` poisoned the expression that read it.

## Approach

- A pure rule in its own file: the error a value read from a cell is. An error value is its error; a plain string spelling a code is that error only when the cell's content was typed (no formula). Everything else is not an error.
- `errorOrder.ts` treats only an error value as an error. The evaluator's reader turns a lone reference to a typed cell spelling a code into that error value, so typed `#N/A` cells keep their current behaviour.
- The reference substitution uses the same rule, the cell's formula telling typed from calculated.

## Scope left out

- A typed cell spelling a code inside a range read by a function (`SUM`, `MATCH`, `COUNTIF`, statistics) is unchanged: those paths do not see which cell a value came from.
- Whether a typed `#N/A` cell should also answer `ISNA` TRUE (it answers FALSE today, while arithmetic over it is `#N/A`) is a separate question.

## Verification

- Differential: main against this branch over generated expressions mixing error literals, error-spelling strings, numbers, text, references to typed and calculated cells, across `+ - * / ^ & = <` and the IS functions. Every changed answer explained by the rule.
- Census old vs new over the recorded goldens: nothing that matched stops matching.
- The generator and the model become a permanent test (the existing modelled-error test gains the new leaves).
