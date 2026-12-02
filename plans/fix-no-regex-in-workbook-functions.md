# Workbook functions have no regular expressions (#439)

## Cause

QuickJS compiles a regular expression in native code that checks for no interrupt. A body could build
a long pattern at run time and compile it, or compile many in a loop, and neither the call's deadline
nor the load budget fires until the compiles are done. Measured on main: a loop of compiles ran for
many times the 50 ms deadline with a single interrupt check.

## Decision

The user chose to turn regular expressions off inside workbook functions, and keep the spreadsheet's
own `REGEXTEST`, `REGEXEXTRACT` and `REGEXREPLACE` for formulas. Guarding every pattern-compiling entry
point was the alternative; it keeps regexes but leaves a hole wherever one entry point is missed.

## Change

- `customFunctions.ts`: each function's context is created without the `RegExp` intrinsic. A literal
  is then a SyntaxError while the body loads, reported as "it uses a regular expression, which a
  workbook function cannot (use REGEXTEST, REGEXEXTRACT or REGEXREPLACE in a formula)". A pattern
  built at run time (`new RegExp`, `match`/`search`/`matchAll` with a string, `Function`/`eval`
  creating a literal) fails its call with `#VALUE!`.
- The README and the tool description say so.

## Tests

`tests/engine/test_customFunctions.ts`, "regular expressions in a workbook function":
- a literal in a body, and one in code a body runs while it loads: the named reason, other functions kept;
- every run-time route to a pattern is `#VALUE!`, the loop of compiles included; plain text methods still work;
- a formula's `REGEXTEST` beside a workbook function still works.
