# A LAMBDA called with the wrong number of arguments

## Problem

`=LET(g,LAMBDA(x,x),g(1,2))` is `#NAME?`: when the arguments do not match the parameters, `nameBinding.ts` left the call `g(1,2)` as written, so `g` read as an unknown function. Inline, `inlineLambdaCalls` returned null and the whole formula became `#VALUE!`, so `=IFERROR(LAMBDA(x,x)(1,2),"z")` was `#VALUE!`.

## Design

Both places a LAMBDA call is inlined (`rewrittenCall` for a name, `inlineLambdaCalls` for a LAMBDA written in place) write `#VALUE!` where the call was. The engine already reads an error written in a formula as that error, so IFERROR, ISERROR and arithmetic around it answer as in Excel. `inlineLambdaCalls` no longer returns null, and the evaluator's null check goes.

## Tests

`tests/engine/test_lambdaArgumentCount.ts`: the readings above, matching calls unchanged, and a generated check of inline and named calls with every argument count.
