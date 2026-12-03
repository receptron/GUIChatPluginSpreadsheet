# A reference in brackets is the reference (#502)

## Problem

A function's argument that is only a reference in brackets, `(A3)` or `((A1:A3))`, is read as its
value. Functions that read a written reference differently from a value then answer otherwise than
without the brackets: `=AVERAGE((A3))` with A3 empty is 0 (not `#DIV/0!`), `=COUNT((A3),1)` is 2,
`=COUNTA((A3))` counts the empty cell, `=SUM((A2))` with text in A2 is `#VALUE!`.

In Excel, brackets around a reference leave it a reference. Not checked in real Excel.

## Rule

One place: where a call's arguments are handed to its handler (`argumentsAsReferences` in
`evaluator.ts`), an argument that is a single reference wrapped in brackets is handed over as that
reference, as if written without them. A pure function in its own file decides it.

- A union in brackets, `(A1,B1)`, is left as it is: it is read as a union already.
- A bracket that holds more than a reference, `(A1)+1`, is left: it is a value.
- LET and LAMBDA keep their arguments as written, as they do now.
- The choosing functions (IF, CHOOSE, ...) keep theirs; what they answer is read by the caller.

## Checks

- The issue's formulas, ROW/ISREF/ISBLANK on a bracketed reference, nested brackets, a union in
  brackets, and arithmetic on a bracketed reference.
- A generated property: for generated calls over generated sheets, the call with a reference
  argument in brackets answers what the call without the brackets answers.
- A main-against-branch comparison over generated formulas: every changed answer equals the answer
  without the brackets.
