# fix: lookups and criteria ranges read a blank array element as a blank cell (#973)

Part of #680. Follows #934, #948, #903, #838.

## Problem

A lookup searching an array a call answers reads its blank elements (`blankElement.ts`) as 0, where it
reads a range's blank cell as blank (null, `lookup-math.ts`): `=MATCH(0,EXPAND({1;2},3,1,),0)` is 3 and
`=LOOKUP(5,SORT(A1:A3))` is 0 with A2 blank, where the same calls over a range holding those cells answer
#N/A and 3. A COUNTIF-family criteria range a call answers reads them as 0 too
(`=COUNTIF(EXPAND({1;2},3,1,),"")` is 0), and XLOOKUP/XMATCH read a blank element as the lookup value as
0 where they read a blank cell as blank.

## Excel

No recorded case covers these shapes. Following the documented blank-cell behaviour (an element stands for
the blank cell it came from), as #903, #934 and #948 did. Excel refuses an array as COUNTIF's range; the
engine accepts one, so it reads one as it reads a range.

## Rule

A blank element in an array a lookup searches is a blank cell there: it matches neither 0 nor "", and an
approximate search passes over it. A blank element as XLOOKUP's or XMATCH's lookup value is a blank one,
as a reference to a blank cell is (MATCH, VLOOKUP, HLOOKUP and LOOKUP already read either as 0). A blank
element in a criteria range a call answers is a blank cell for the criteria.

## Change

- One pure rule (`lookupBlankCells.ts`): a call's table with each blank element as the lookups' blank (null).
- `lookupReading.ts`: `lookupCells` and the table VLOOKUP/HLOOKUP search read a call's table keeping blank
  elements, through that rule; the lookup value of XLOOKUP/XMATCH is blank when it is a blank element.
- `lookup.ts`: LOOKUP's vectors read alike. What a lookup answers is left as it is.
- `rangeReading.ts`: a criteria range a call answers keeps its blank elements as blank cells.

## Left out

- What a lookup answers from an array (`XLOOKUP(3,{1;2;3},EXPAND({1;2},3,1,))&"y"` stays "0y", as the
  same call over a range does).
- Database functions' criteria.

## Verification

- census2 old (origin/main) vs new over every golden of the four targets: none lost.
- Old-vs-new differential over generated sheets: each lookup / criteria function over a producer, against the
  same function over a range holding the cells the producer's elements stand for; every changed answer
  equals the range's.
- Permanent generated test (printed seed) of that property; mutation checks on each part.
