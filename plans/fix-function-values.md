# Fix: function values — bare function names, calling a non-LAMBDA, IF/CHOOSE-chosen functions (#780)

Part of the #680 census, row 11.

## Rules (Excel)

- A function's name written without a call (`SUM`, `sum`) is a function value, as an uncalled LAMBDA is.
  Shown in a cell it is `#CALC!`. IF, CHOOSE, INDEX, IFERROR, LET and the LAMBDA helpers pass it on.
- A function value used as a value is `#VALUE!`: an operand of an operator (`ABS+1`, `SUM(1,2)+SUM`,
  `SUM({1,2})&ABS`), or an argument of a function that reads values (`ABS(SUM)`, `CONCAT(LAMBDA(x,x),"a")`).
- TYPE of a function value is 128; ISERROR and ISERR are FALSE; ERROR.TYPE is `#N/A`.
- Calling IF or CHOOSE whose choices include a function calls the chosen one: `IF(TRUE,ABS,SUM)(-3)` is 3,
  `CHOOSE(1,SUM,ABS)(5)` is 5, `IF(TRUE,MAX)({1,2})` is 2. A plain value chosen and called is `#VALUE!`
  (its own error first); IF's missing branch is FALSE.
- Calling a reference is `#REF!` (`A1(1)`, a LET name or LAMBDA parameter bound to a reference). A cell-like
  word past Excel's grid (`XYZ1`) is a name, and an unknown one is `#NAME?`.
  Calling a value that holds no function is `#VALUE!` (`LET(f, 5, f(1))`, `LAMBDA(p,N(p))(1)(2)`), or the
  value's own error when it is one.

## Design

The engine has no syntax tree; LAMBDA calls are inlined as text. The new rules are text rules too, in pure
files given the registry's "is this a function" as a predicate:

- `src/engine/calledText.ts`: the names written in a formula, and what a call written after some text calls
  (a reference, a value that holds no function, or something that may answer a function).
- `src/engine/functionValues.ts`:
  - function-value atoms (a bare registered name that is not a reference, a logical or a name bound by an
    enclosing LET or LAMBDA; or a valid uncalled LAMBDA) and what holds each one: an operator beside it, or
    the call whose argument it is. An atom used as a value is written as `#VALUE!`.
  - a call of IF/CHOOSE among whose choices is a name, cell or LAMBDA is written as the call of each choice
    (a cell `#REF!`, a plain value `LAMBDA.CALLED(value)`).
  - a call written after a reference or a closing bracket: a reference is `#REF!`; a bracketed name, LAMBDA
    or IF/CHOOSE of functions loses its brackets; text that holds no function is `LAMBDA.CALLED(text)`;
    anything else, or anything holding a LET/LAMBDA-bound name, is left as it was.
- `LAMBDA.CALLED` (internal, `let-lambda.ts`): its argument's error, else `#VALUE!`.
- `nameBinding.ts`: a LET name or LAMBDA parameter bound to text that is called is written as the bracketed
  text called, which the rules above then read. Left as written when both the text and an argument hold a
  LAMBDA, so a LAMBDA handed itself is not inlined without end.
- `let-lambda.ts`: a LET name bound to IF/CHOOSE of functions keeps the text, so a call of it calls the
  chosen one.
- `information.ts`: an argument that is a function-value atom is inspected as a function (TYPE 128).
- `evaluator.ts`: the passes run after LAMBDA inlining (and inlining again when a pass changed the text); a
  formula that is nothing but a bare function name is `#CALC!`.

## Left out (costed)

- Recursion by self-application (`LET(f,LAMBDA(g,n,IF(n>10,n,g(g,n+1))),f(f,1))`): inlining is eager text
  substitution. Letting the call through works, but every level is expanded before any condition is read,
  so the time grows exponentially with depth. It needs calls inlined lazily, one level per evaluation.
- A function value reached through a call and then used (`IF(TRUE,SUM)+1`, `TYPE(IF(TRUE,SUM))`): the text
  rule sees only what is written beside the atom.
- A function chosen at run time by something other than IF/CHOOSE written in the formula
  (`INDEX`, `SWITCH`, a LAMBDA's answer) and then called.
- REDUCE keeping a reference as its initial accumulator.

## Verification

- Census over every golden, old vs new: the row's cases match, none that matched before fails.
- Old-vs-new differential over generated LAMBDA/LET/MAP/REDUCE/IF/CHOOSE forms; every changed answer
  explained by a rule above; generator (`tests/engine/functionValueForms.ts`) and properties
  (`tests/engine/test_functionValues.ts`) kept as a permanent test.
