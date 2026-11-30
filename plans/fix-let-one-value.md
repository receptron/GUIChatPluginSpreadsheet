# fix: AND / OR / XOR read text a LET answers directly (#233)

`=AND(LET(x,"hello",x),TRUE)` was TRUE: AND reads a call that may answer a table (LET may) as a
table and skips its text, and a one-cell table looks exactly like one value. Excel reads text given
directly as `#VALUE!`.

Change: `src/engine/letCalculation.ts`, `letAnswersOneValue(text, answersTable)`, a pure function.
It writes the LET's names out in its calculation and decides whether the calculation is neither a
reference nor a table. AND / OR / XOR read such a LET's answer as a value written directly, as they
already did for a name bound to one value.

Verification: a differential of AND / OR / XOR over generated arguments with and without LETs. Every
change equals the same values written in place, except where the inlined form wraps a reference in
brackets, `(A1)`, which this engine reads as a value; that is a quirk of the comparison. Tests:
`tests/engine/test_letOneValue.ts`.
