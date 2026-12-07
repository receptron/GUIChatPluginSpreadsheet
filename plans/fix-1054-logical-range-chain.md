# A range chain of logicals (`TRUE:TRUE`) is no reference (#1054)

Part of #680. Follow-up to #1046.

## Problem

`ISREF(TRUE:TRUE)` answers TRUE, `AREAS(TRUE:TRUE)` 1 and `INDEX(TRUE:TRUE,1,1)` an error of its own, while
`=TRUE:TRUE` and `SUM(TRUE:TRUE)` answer #VALUE!. The functions that read an argument as a reference (ISREF, AREAS,
INDEX, SHEET, FORMULATEXT and others) ask `isSoleReference` / `isSoleRangeReference` (`spillCandidate.ts`), whose
whole-column pattern accepts any two words joined by `:`. The range-operand classifier (`rangeOperands.ts`) already
reads an unquoted TRUE or FALSE as a logical, and a word past the grid as a name. The generated test in
`test_rangeOperands.ts` draws these formulas and fails on some seeds (`RANGE_OPERATOR_SEED=75179`).

## Rule

Excel's range operator: the first operand that is no reference decides, its error if it is one, else #VALUE!. A
logical is a value, so `TRUE:TRUE` is #VALUE!, and ISREF of it is FALSE. No golden records the case; the range rule
and the engine's own top-level answer agree.

## Approach

`spillCandidate.ts` keeps its patterns as a shape filter, and a text matching a range pattern is a reference only
when the classifier reads it as one (`wholeReference`). Every reader of a written range then asks the one classifier
what each end is. No special case for TRUE.

## Proof

- Old vs new differential over generated argument texts and formulas; every changed answer explained by the rule.
- The generated range-operator test over many seeds, before and after.
- Census (single-sheet and multi-sheet) old vs new; mutation check; `yarn bench` old vs new.
