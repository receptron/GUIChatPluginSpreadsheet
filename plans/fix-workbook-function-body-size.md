# A workbook function's body has a length limit (#430)

## Cause

Compiling a regular-expression literal is native QuickJS work, and no interrupt can stop it: neither
the load step budget nor a wall clock. Its cost grows faster than the literal's length (an
alternation of many branches), and no limit existed on a body's size, so one long literal could hold
loading for seconds.

## Fix

- `customFunctionSpecs.ts`: `MAX_BODY_CHARACTERS`. `problemWith` refuses a longer body with a reason
  that names the limit, before anything is compiled. The limit is chosen so that the worst literal
  that fits still loads quickly, and it is far above any function written by hand.
- README and the tool description state the limit, so an agent writing a function knows it.

## Not in this change

A pattern built while the code runs (`new RegExp(longString)`, at load or in a call) is compiled by
the same uninterruptible native code, and the size limit does not bound it, because the string can
be built at run time. Its fix is a design decision (guard every pattern-compiling entry point, turn
regular expressions off inside workbook functions, or run QuickJS in a terminable worker), filed as #439.

## Tests

`tests/engine/test_customFunctions.ts`:
- the limit exactly, and one character past it;
- a long alternation literal refused, with the other functions still loaded;
- the longest allowed body, written as the worst literal, still loads.

## Later

#439 turned regular expressions off inside workbook functions (`plans/fix-no-regex-in-workbook-functions.md`). The regex cases above no longer arise: a literal does not load, and a pattern built at run time fails its call.
