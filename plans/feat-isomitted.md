# ISOMITTED, and a LAMBDA argument written empty (#412)

## Problem

`=LAMBDA(a,b,a+b)(1,)` is `#ERROR!`: the empty argument was written into the body as `()`. ISOMITTED is not a function, so a LAMBDA cannot have an optional parameter.

## Design

- `nameBinding.ts` `inlinedCall` is the one place a LAMBDA call's arguments are written into its body, for a call written inline and for one through a name. An argument written empty is bound to `LAMBDA.OMITTED()`.
- Empty brackets `f()` are one argument written empty, as `splitArguments` already reads them. A LAMBDA without parameters takes them as no arguments.
- `ISOMITTED(value)` reads its argument's text: TRUE when it is nothing but `LAMBDA.OMITTED()` in brackets.
- `LAMBDA.OMITTED()` is an internal function answering 0, as an empty argument reads elsewhere (#288).
- A call with fewer or more arguments than parameters is unchanged (`#VALUE!`).

## Tests

`tests/engine/test_isOmitted.ts`: the readings above, plus a generated check that ISOMITTED marks exactly the empty arguments and a sum over the parameters adds only the given ones.
