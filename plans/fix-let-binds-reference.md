# A LET name bound to a call that answers a reference (#495)

## Rule

A LET name whose value is a call answering a reference (INDEX, OFFSET, INDIRECT, IF, CHOOSE, IFS, SWITCH, a nested LET) stands for that reference, as a name bound to a written reference already does. The reference is found by the walk #493 added (`referenceThrough`, through `namedReference`'s steps), so a name and an argument read a call alike.

## Steps

1. `chosenArgument.ts`: the walk moves here as `referenceNamedBy(arg, context)`, null when the argument names no reference, so `chosenOf` can bind a LET's names with it; `namedReference` (reference-calls.ts) answers it or the argument as written.
2. LET's handler (`let-lambda.ts`): before holding a value, a bound call that names a single reference binds the name to it. Only for a call that answers alike when evaluated again (`evaluatesAlike`), so a volatile condition is never decided twice.
3. LET read in place (`unionCalls.ts`, `InPlaceWriting`): an injected `referenceOf` binds a name the same way, so `ROW(LET(x,INDEX(A1:A5,3),x))` and an aggregate over a LET read the reference. `chosenOf` always passes the walk, and the evaluator's readings of an empty cell or a range a LET answers (`LET(x,INDEX(C1:C5,2),x)&"!"`) pass `alikeReferenceOf`, the walk for a call that answers alike when evaluated again. A name bound to a nested LET is that LET's calculation written in place, so an empty cell it answers reads as empty.

## Left out

- IFERROR and IFNA: Microsoft's pages say nothing of a reference through them.
- A LET call at a range end (`SUM(LET(x,A3,x):A5)`): 0 on main for a written reference too, so a separate gap.
- A binding that names an error code (held as the error it is) or a union (bound as written already).
- A bound call holding a draw or a workbook function: it stays a value, so its condition is decided once.

## Tests

`tests/engine/test_letBindsReference.ts`: the issue's formulas; each against the reference written directly over generated bindings; a volatile condition decided once. A differential run of LET formulas, main against the branch.
