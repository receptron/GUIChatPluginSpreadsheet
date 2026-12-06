# Fix: LAMBDA optional parameters, curried calls, and a left-out parameter read as blank (#707)

Part of the #680 census, row 24.

## Rules (Excel)

- A parameter written in square brackets (`LAMBDA(x, [y], …)`) is optional. A call may leave out the
  trailing arguments only when every parameter left out is optional; otherwise it is `#VALUE!`. More
  arguments than parameters is `#VALUE!`.
- A left-out parameter, whether written empty (`f(1,)`) or missing from the end of the call, is omitted:
  ISOMITTED is TRUE, the information functions (ISBLANK, TYPE, …) read it as blank, and arithmetic reads it as 0.
- A LAMBDA whose body is a LAMBDA answers that LAMBDA, so `LAMBDA(x, LAMBDA(y, x+y))(3)(4)` is 7. Brackets
  around a LAMBDA do not change it, so `(LAMBDA(x, x+1))(5)` is a call. A LAMBDA left uncalled is still `#CALC!`.

## Changes

- `nameBinding.ts`: a `Lambda` carries which parameters are optional. A pure rule decides how many
  arguments a LAMBDA accepts. An inlined call whose body is a lone LAMBDA is written without the
  bracket around it, and a bracket holding nothing but a LAMBDA that is called loses that bracket
  before calls are inlined.
- `boundNames.ts`: the test for an omitted parameter's text lives here, so ISOMITTED and the
  information functions share it.
- `let-lambda.ts`: LAMBDA's own validity check, and MAP/BYROW/REDUCE/…, use the same rule for
  accepting a number of arguments.
- `information.ts`: an omitted parameter is inspected as blank.

## Verification

- The census over every golden the change touches, old vs new: the row's cases now match, and no
  case that matched before fails.
- An old-vs-new differential over generated LAMBDA, LET and helper formulas (nested, curried, optional,
  left-out). Every changed answer is explained by a rule above. The generator and the property are kept
  as a permanent test.
