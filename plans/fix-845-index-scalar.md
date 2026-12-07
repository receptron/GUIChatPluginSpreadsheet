# fix: INDEX of a scalar reads it as a 1×1 table (#845, part of #680)

## Goal

`INDEX(STDEV.P({1,1},2,3,4,5),2)` is `#REF!` in Excel; the engine throws and shows `#ERROR!`. INDEX's first argument, when it is neither a reference nor a call `answersTable` recognises, must be read as the value it answers, and one value as a 1×1 table.

## Rule

Excel reads a value that is no reference as it reads a single cell holding it. Over a 1×1 table the existing `indexPositions` rule (`src/engine/indexPositions.ts`) and `resolveIndexArea` already give Excel's answers: index 1 or 0 picks the value, 2 or more is `#REF!`, a negative index is `#VALUE!`. No new position rule is added.

## Approach

- `lookup.ts`: split the "table a call answers" layout out of `lookupTable` (`calledTable`), and give INDEX its own reader `indexTable`: a reference or a recognised call as before; anything else that is not a reference is read through the call reader (`getCalledTableKeepingBlanks`, which already answers one value as a 1×1 table).
- VLOOKUP / HLOOKUP keep `lookupTable` as it is (their scalar tables are unrecorded).
- `referenceCalls.ts` is not touched: an INDEX that reads no reference is already left as written there.

## Left out

- ISFORMULA / FORMULATEXT over a range do not lift in the engine (`INDEX(ISFORMULA(A1:A2),2)` is TRUE in Excel). After this change those answer `#REF!`; the lifting is a separate defect.
- An INDEX of a non-reference at a range end (`A1:INDEX(5,1)`, Excel `#VALUE!`) reads as `A1:INDEX({5},1)` already does.

## Verification

- Census old vs new over every golden that writes `INDEX(`.
- Differential old vs new over generated scalar kinds (number, text, boolean, error, a call answering one value, a single cell) × index forms (1, 0, 2, omitted column, negative, with a column) × readers (the value, ROWS, COLUMNS, ISREF): every change is an old `#ERROR!` becoming the answer of a single cell holding that value.
- Permanent test: the generator and the property "INDEX of a value reads like INDEX of a single cell holding it; ROWS/COLUMNS of a picked value are 1, ISREF is FALSE".
