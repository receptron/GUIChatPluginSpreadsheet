# fix: a lookup's blank found cell answers a blank element (#982)

Part of #680 (blank-element follow-ups: a blank cell returned by a lookup and joined with text gives "0y";
`CONCAT(((XLOOKUP(…))))` in an argument list).

## Defect

VLOOKUP and HLOOKUP answered a blank found cell as 0, both from a referenced table and from a call's table,
where the blank element was read as a number on purpose. LOOKUP's vector form did the same. XLOOKUP answered 0
whenever it was not rewritten as the reference it finds: a lookup array that is not a written reference
(`XLOOKUP(2,{1;2;3},B1:B3)`), a call as the return array, or the call in brackets inside an argument list
(`CONCAT((XLOOKUP(2,A1:A3,B1:B3)),"y")`). So `…&"y"` gave "0y" and `…=""` gave FALSE.

## Rule

No recorded golden covers a scalar lookup joined with text. The documented blank-cell rule (blankElement.ts)
applies: a blank answer reads as "" joined as text and equals "". It reads as 0 as a number, ISBLANK is TRUE,
and it is shown as 0. INDEX and XLOOKUP over references already answer this way through the reference rewrite.

## Change

- `lookup.ts`: VLOOKUP/HLOOKUP answer the found cell as it is. A call's table already holds a blank element;
  a blank cell of a referenced table becomes one (`foundCell`).
- `lookup-vector-math.ts`: LOOKUP's blank answer cell is a blank element.
- `xlookup.ts`: the single-cell answer is a blank element when the return array holds a blank there: a blank
  element of a call's table, or a blank cell of a return array written as one row or column (`isBlankReturnedCell`).

Left as it was:
- Producers that don't keep blanks themselves: HSTACK, TRANSPOSE, SORTBY.
- COUNT/AVERAGE/SUM over a scalar VLOOKUP/HLOOKUP/LOOKUP still read its calculated value.

## Proof

- Census old vs new over all four targets.
- Old/new differential (generated sheets × lookups × readers): every changed answer equals the same reader over
  a blank cell (or, for an array of keys, over the lifted INDEX of the cells found).
- Permanent generated test `test_lookupBlankAnswer.ts` (seed printed): each reader over each lookup, as written
  and in brackets, answers as over the cell it finds.
- Mutation: inverting each decision fails the new tests.
