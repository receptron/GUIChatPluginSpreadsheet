# A date written as text in a formula stays text (#549)

## Problem

`evaluateFormula` turned a quoted date (`"2024-01-10"`, `"1/2/2024"`) into its serial before anything read it, in two places:

- a formula that is one literal;
- every literal in an arithmetic expression.

So `="2024-01-10"` was a number, and every function given such a literal saw a number. Excel's recorded answers (IronCalc's test workbooks, saved by Excel) differ: SUMSQ of that cell is 0, SIGN of `=" 2024-01-10 "` is `#VALUE!`, DATEVALUE of either is 45301, and `NOT("1/1/2024")` is `#VALUE!`.

## Rule (from the recorded answers)

- A text literal is text, wherever it is written.
- Where a number is needed, text that is a date reads as its serial, but not with spaces around it (`--"2020-01-01"` is 43831; SIGN of the spaced text is `#VALUE!`). Text that is a number still reads with spaces around it (`" 10 "` is 10, recorded in GCD_LCM.xlsx).

## Change

- `src/engine/numericCoercion.ts`: `numberFromText(text, preferDDMMYYYY)` is the rule, pure. `toScalarNumber` reads text through it.
- `src/engine/evaluator.ts`:
  - a lone literal is its text;
  - the blanket rewrite of quoted dates in arithmetic is gone;
  - `textOperandsAsNumbers` and the error-order check read operands through `numberFromText`, with the sheet's day/month order.
- `src/engine/textArithmetic.ts`: the reader is a required parameter.
- The sheet's day/month order is a required argument of `numberFromText` and `toScalarNumber`, so the type checker finds every reader; each passes `dayFirst(context)`. Before this, a day-first sheet read `"1/5/2024"` as January 5 in ABS, ISEVEN, GCD and the rest.
- The readers that took numeric text but missed date text now that literals arrive as text:
  - GCD, LCM and MULTINOMIAL (`wholeNumberReading`, recorded `GCD({4,"2024-01-10",12})`);
  - ISEVEN and ISODD;
  - VALUE.
- `tests/engine/fixtures/input/date.json` looked up `"6/1/2024"` among date cells, which Excel answers `#N/A`; it now looks up `DATEVALUE("6/1/2024")`, and the text lookup is pinned as `#N/A` in the new test.
- README and the agent prompt say a quoted date in a formula is text, and to write `DATE(…)` to compare with a date cell.

## Found by a differential

Every registered function was run over date-literal arguments on main and on this branch, and each changed answer compared with the same call given numeric text (`"45301"`). Where the two disagreed outside text functions, the reader was moved to `numberFromText` (the three above). The remaining changes treat a date literal as they already treated numeric text (an array element is skipped by SUM, a logical argument is `#VALUE!`), and the complex-number and base functions answer `#NUM!` for text that is no number in their form, as Excel does.

## Left alone

- CHOOSE's index reads date text month first: no context reaches it, and a date's serial is past any list either way.

- `toNumber` and `holdsNumber` (range reads and criteria) still read numeric text only, as before.
- NUMBERVALUE of date text is `#VALUE!`: no recorded answer.
- Text produced by a formula and compared with a date (`=A1>"2024-01-01"`) now compares text with a number, as Excel does.
