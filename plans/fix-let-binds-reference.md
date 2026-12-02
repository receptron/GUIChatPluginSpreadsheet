# A LET name bound to a call that answers a reference (#495)

## Rule

A LET name whose value is a call answering a reference (INDEX, OFFSET, INDIRECT, IF, CHOOSE, IFS, SWITCH, a nested LET) stands for that reference, as a name bound to a written reference already does. The reference is found by the walk #493 added (`referenceThrough`, through `namedReference`'s steps), so a name and an argument read a call alike.

## Steps

1. `reference-calls.ts`: export the walk as `referenceNamedBy(arg, context)`, null when the argument names no reference; `namedReference` keeps answering the argument as written then.
2. LET's handler (`let-lambda.ts`): before holding a value, a bound call that names a single reference binds the name to it. Only for a call that answers alike when evaluated again (`evaluatesAlike`), so a volatile condition is never decided twice.
3. LET read in place (`unionCalls.ts`, `InPlaceWriting`): an injected `referenceOf` binds a name the same way, so `ROW(LET(x,INDEX(A1:A5,3),x))` reads the reference. `chosenOf` passes the walk when `namedReference` asks.
4. The range operator: a LET call beside `:` is replaced by its reference as a choosing call there is (`choiceRanges.ts`).

## Left out

IFERROR and IFNA (Microsoft's pages say nothing of a reference through them), and a binding that names an error code or a union (a union is bound as written already).

## Tests

`tests/engine/test_letBindsReference.ts`: the issue's formulas; each against the reference written directly over generated bindings; a volatile condition decided once. A differential run of LET formulas, main against the branch.
