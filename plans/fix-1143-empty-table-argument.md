# An array function's table written empty is a blank element (#1143, part of #680)

## Problem

A table place of the array functions written empty (`=VSTACK(1,,2)`, `=HSTACK(,1)`, `=SORT(,1)`,
`=INDEX(,1)`) reached the handler as empty text, so `=TYPE(INDEX(VSTACK(1,,2),2))` was 2 and
`=COUNT(SORT(,1))` 0, where the same call reading a name LET bound empty, or MAP reading its array
written empty (#1131), reads one blank element.

## Decision

No recording (formulon goldens, oracles) shows Excel's answer for these. Taken the recommended option:
read the place as one blank element, the reading LET and MAP/BYROW already give an empty argument. The
decision is recorded on #680.

## Rule

`emptyArgumentsAsRead` (emptyArgumentRefusal.ts) maps an empty argument by place. A new table of places
names, per array function, the place that is a table: every place of VSTACK and HSTACK, the first of
SORT, SORTBY, INDEX, TOCOL, TOROW, WRAPROWS, WRAPCOLS, TAKE, DROP, EXPAND, CHOOSEROWS, CHOOSECOLS,
UNIQUE, FILTER and ARRAY_CONSTRAIN. Written empty there, it becomes the blank element call
`emptyValueText` already writes for LET. The places with a reading of their own keep it.

## Out of scope

- The other places of those functions (sort index, rows to take): they keep their own readings.
- MMULT, TRANSPOSE and the functions refusing an empty array: unchanged.

## Behaviour to confirm

- A trailing empty place (`=VSTACK(1,2,)`) is now one blank row, as `LET(e,,VSTACK(1,2,e))` is.

## Verification

- Tests both ways: the places mapped and the ones left alone; engine answers for VSTACK, HSTACK, SORT,
  INDEX; empty text written there still text; MMULT still #VALUE!.
- Generated formulas: old vs new over calls with an empty table place against the same call reading a
  name LET bound empty. Kept as a test: each empty place answers as the LET anchor.
- Census of recorded cases before and after.
