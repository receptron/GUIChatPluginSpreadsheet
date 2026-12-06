# Fix: function values — bare function names, calling a non-LAMBDA, IF/CHOOSE-chosen functions (#780)

Part of the #680 census, row 11.

## Rules (Excel)

- A function's name written without a call (`SUM`, `sum`) is a function value, as an uncalled LAMBDA is.
  Shown in a cell it is `#CALC!`. IF, CHOOSE, INDEX, IFERROR, LET and the LAMBDA helpers pass it on.
- A function value used as a value is `#VALUE!`: an operand of an operator (`ABS+1`, `SUM(1,2)+SUM`,
  `SUM({1,2})&ABS`), or an argument of a function that reads values (`ABS(SUM)`, `CONCAT(LAMBDA(x,x),"a")`).
- TYPE of a function value is 128; ISERROR and ISERR are FALSE; ERROR.TYPE is `#N/A`.
- Calling IF (with both branches) or CHOOSE whose choices are functions calls the chosen one:
  `IF(TRUE,ABS,SUM)(-3)` is 3, `CHOOSE(1,SUM,ABS)(5)` is 5.
- Calling a reference is `#REF!` (`A1(1)`, a LET name or LAMBDA parameter bound to a reference).
  Calling a value that holds no function is `#VALUE!` (`LET(f, 5, f(1))`, `LAMBDA(p,N(p))(1)(2)`).

## Design

The engine has no syntax tree; LAMBDA calls are inlined as text. The new rules are text rules too, in a
pure file `src/engine/functionValues.ts`, given the registry's "is this a function" as a predicate:

- A scan finds function-value atoms (a bare registered name that is not a reference, a logical or a name
  bound by an enclosing LET or LAMBDA; or a valid uncalled LAMBDA) and what holds each one: an operator
  beside it, or the call whose argument it is. An atom used as a value is written as `#VALUE!`.
- A call of IF/CHOOSE whose choices are all atoms is written as the call of each choice.
- A call written after a reference or a closing bracket is classified: a reference is `#REF!`; text that
  holds no LAMBDA and no bare name is a value, `#VALUE!`; anything else is left as it was.
- `nameBinding.ts`: a LET name or LAMBDA parameter bound to text that is called is classified the same way.
- `information.ts`: an argument that is a function-value atom is inspected as a function.
- `evaluator.ts`: a formula that is nothing but a bare function name is `#CALC!`.

## Left out (costed)

- Recursion by self-application (`LET(f,LAMBDA(g,n,IF(n>10,n,g(g,n+1))),f(f,1))`): inlining is eager
  text substitution, so a guarded recursion would expand without end. It needs calls inlined lazily,
  one level per evaluation, with a depth count across evaluations.
- A function value reached through a call and then used (`IF(TRUE,SUM)+1`, `TYPE(IF(TRUE,SUM))`): the
  text rule sees only what is written beside the atom.
- REDUCE keeping a reference as its initial accumulator.

## Verification

- Census over the touched goldens, old vs new: the row's cases match, none that matched before fails.
- Old-vs-new differential over generated LAMBDA/LET/MAP/REDUCE/IF/CHOOSE forms; every changed answer
  explained by a rule above; generator and property kept as a permanent test.
