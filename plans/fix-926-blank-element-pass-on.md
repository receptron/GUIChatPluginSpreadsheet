# fix: choosing functions and LET pass a blank array element on (#926)

Part of #680. Follows #903 (blank elements read as text), #892, #838.

## Problem

A blank array element (`blankElement.ts`) chosen by IF, IFS, CHOOSE, SWITCH, IFERROR or IFNA, or held
and answered by LET, comes out as 0: `=IF(TRUE,INDEX(A1:A3,{2}))&"x"` is "0x" with A2 blank, where Excel
gives "x", as it does for `=IF(TRUE,A2)&"x"`.

## Rule

A choosing function or LET passes on what it chose or held as it is. A blank element stays a blank
element, and each reader then reads it as a blank cell (`blankElementRead`). Readers that do not ask for
blank elements still get 0 at the `evaluateFormula` boundary, so their answers do not change.

## Change

- `answerArgumentWhole` (the chosen argument answered whole) evaluates keeping blank elements.
- IFERROR and IFNA read their first argument keeping a blank element, because they answer it as read
  when it is no error. The other deciding reads stay as they are.
- LET holds its values and answers its calculation through `evaluateTableKeepingBlanks`. This is now
  handed to function handlers next to `evaluateTable`.
- A call taken element by element (`IFERROR(SORT(A1:A3),1)`) keeps a blank element its element formula
  answers. In the cell's own formula, the element is still 0, as a spill shows it.

## Left out

- COUNT over IFERROR/IFNA of a single blank element (`COUNT(IFERROR(INDEX(EXPAND({1;2},3,1,),3),1))`):
  COUNT reads that argument as one value, as 0. This is a reader change, not a pass-on.

- Comparisons (`INDEX(A1:A3,{2})=""`): their own PR.
- LAMBDA calls, MAP/BYROW/REDUCE elements: these still read through `evaluateValue`.
- A blank element as a deciding argument (an IF condition, a SWITCH expression) is read as 0, as before.

## Verification

- census2 old (origin/main) vs new over every golden it runs: none lost.
- Old-vs-new differential over generated producers × choosers × readers. Every changed answer must be
  the reader's answer for the blank cell the element stands for.
- Permanent property test: a reader over a chooser of a producer answers as the same reader over the
  chooser of the references its elements stand for.
