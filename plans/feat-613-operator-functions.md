# feat: Google Sheets operator functions (#613)

## Problem

Google Sheets names each operator as a function: ADD, MINUS, MULTIPLY, DIVIDE, POW, EQ, NE, GT,
GTE, LT, LTE, UMINUS, UPLUS and UNARY_PERCENT. Each Google page says the function is "equivalent
to" its operator. In this engine every one of them is `#NAME?`.

## Approach

- `operator-functions-math.ts` (pure): a name and its operands go in, and the expression the
  operator forms comes out, e.g. `(a)+(b)`, `-(a)` or `(a)%`. Any other name, or the wrong
  number of operands, gives null.
- `operator-functions.ts`: evaluate each argument, write it as a literal, and evaluate the
  expression. The operator's own code then decides coercion, which error wins, and
  comparisons. Three kinds of operand are handled before that:
  - an error is written as its error literal, so the operator decides precedence (`ADD("x",1/0)` is `#VALUE!`, as `"x"+1/0` is);
  - a failure an argument raises (`1/0`) is read as its error value;
  - a lone reference to a blank cell stays itself, so `EQ(A1,"")` reads A1 as blank.
- UPLUS answers its value unchanged. Its Google page says "returns a specified number,
  unchanged". Text stays text.
- The names are added to the elementwise set in registry.ts, so an array argument is taken
  element by element, as the operator does.
- The functions get a new category, Operator, which has its own section in the README.
- Two places that read a function name had to change for these names:
  - The evaluator's call scan tried a call at every character, so it found the `POW(` inside the
    engine's own `__pow(` and the `SUM(` inside `_SUM(`. Before POW was registered, `=__pow(2)(3)`
    was `#NAME?` only by accident (an unknown `pow`). A call found inside a longer name now
    makes the whole name `#NAME?`. Where the name starts is a pure function,
    `nameStartBefore` in functionName.ts.
  - let-lambda's pattern for a function passed by name (`MAP(x, UNARY_PERCENT)`) did not allow `_`.
    #607 missed it. It now reads `FUNCTION_NAME_SOURCE`.
- CONCAT is not touched. Excel's variadic CONCAT is already registered, and with two values it
  gives what Google's two-value CONCAT gives.

## Verification

- A generated test runs each binary function on random pairs of single-atom operands and
  compares it with `a op b`: numbers, numeric text, other text, booleans, blank cells, errors in
  cells and literals, and raised errors. UMINUS is compared with `-a` the same way. The seed is
  printed, and `OPERATOR_FUNCTION_SEED` replays a run.
- The exhaustive version of that comparison (every pair) was run once before commit, and every
  binary pair agreed. The only differences were in UNARY_PERCENT on quoted text. There the
  engine's `"7"%` answers its own formula text: that is an engine bug, and UNARY_PERCENT gives
  the Excel answer (0.07).
- Google's sample usages are tests.
- The call-scan change was checked by running generated formulas through main's evaluator and
  this branch's, with names prefixed by `_`, `__`, digits, letters and `a.`, and `__pow` calls
  mixed in. Every formula that answered differently either calls a new function or has a call
  inside a longer name, which is now `#NAME?` (main answered `#ERROR!`, `#VALUE!` or `#N/A`
  there).
