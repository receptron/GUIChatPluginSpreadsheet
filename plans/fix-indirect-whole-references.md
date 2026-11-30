# INDIRECT of whole columns and rows (#361)

## Problem

`INDIRECT("A:A")`, `INDIRECT("1:1")` and R1C1's `INDIRECT("C1",FALSE)` are `#REF!`. Written whole references are bounded to the sheet's data (`boundWholeReferences`) before a formula is evaluated; INDIRECT's reference is substituted after that, so it reaches the readers unbounded. R1C1 whole rows and columns (`R2`, `C1`, `R[1]`, `C[-1]`, `R`, `C`) were not read at all.

## Plan

- `referenceArithmetic.ts`: `indirectWholeText(text, isA1, current)` — pure. The whole columns or rows text names, as A1 text after its sheet prefix; null off the sheet (#REF!); undefined for text that names none.
- `EvaluatorContext.boundWholeReferences`: the calculator's own bounding, given to the evaluator.
- `referenceCalls.ts` INDIRECT: a whole reference is bounded through it, so it reads exactly as the same reference written out.

## Tests

`tests/engine/test_indirectWhole.ts`: the pure reader in both directions, engine answers, other sheets, piece-by-piece calls, and a generated check that `SUM(INDIRECT(text))` equals `SUM(<written whole reference>)` for A1 and R1C1 text.
