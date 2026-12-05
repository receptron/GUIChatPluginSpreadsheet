# feat: function names with `_`, and ARRAY_CONSTRAIN (#555)

## Problem

Google Sheets spells some functions with an underscore (`ARRAY_CONSTRAIN`). The engine's
call-name pattern allows only letters, digits and `.`-joined parts, so such a name is never
read as a call. `=ARRAY_CONSTRAIN({1,2;3,4},1,1)` spills a grid of `#NAME?`: the array scanner
stops at the `_`, takes `{1,2;3,4}` for an operand and lifts over it.

## Scope

- One pattern for "a name written before `(`", in a new leaf module `src/engine/functionName.ts`
  (registry imports arrayExpression, so the pattern cannot live in registry for arrayExpression
  to use). Parts may hold `_` after the leading letter.
- Every place that recognises a call reads it: evaluator, cellBuilder, arrayExpression (without
  it `1+ARRAY_CONSTRAIN(…)` lifts over the input), dateDisplay's `leadingCall`, and the README
  list check in test_documentedFunctions.
- unionArguments' name-before-bracket is left as it is: it only asks whether a name evaluates its
  pieces (IF, LET, …) or reads union areas, and no such name holds `_`; widening it changed no answer.
- Not changed: the names a custom function may be defined with stay letters and digits
  (`DEFINABLE_FUNCTION_NAME_SOURCE`); a test pins that `MOVING_AVG` is refused. Names that
  already allowed `_` (LET/LAMBDA bindings, `answersAlike`, `choiceRanges`) are untouched.
- ARRAY_CONSTRAIN(input_range, num_rows, num_cols): the first num_rows rows and num_cols columns
  (TAKE's slice); a count past the table's size takes all of it. A count is truncated; below 1,
  or left empty, is `#NUM!` — Google's page does not say, see Items to Confirm.

## Verification

- Differential: a probe of underscore and non-underscore formulas run on main and on the branch;
  only the new names may change.
- Generated property: every registered function name, called on generated arguments, answers
  the same on main and on the branch (none of them holds `_`).
- Full suite chain; the probe is kept as tests.
