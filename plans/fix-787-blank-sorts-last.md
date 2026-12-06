# fix #787: SORT and SORTBY put a blank cell of a range last

Part of #680 (row "Blank cells inside arrays").

## Rule (from the recordings)

- `SORT(A1:A3)` with A2 blank is {1;2;0}: the blank goes after every value and shows as 0.
- With A3 `#N/A`, the blank comes after the error as well.
- A cell holding a formula's empty text is not blank: it sorts as the text it is.
- Descending order and SORTBY keys are not recorded with blanks. They follow Excel's sort, where blanks always go last (Items to Confirm).

## Change

- A pure rule file `src/engine/functions/sortBlanks.ts`: which cells of a range's blank-keeping read are blank, the mask of a range read as rows, and the order of two cells by blankness (blank after anything, ties left to the value order).
- `array-functions-math.ts`: a sort key carries the blankness of each of its cells; `sortedByKeys` orders by it before the value order. `sortTable` and `sortTableBy` take optional blank masks.
- `array-functions.ts`: SORT and SORTBY read the mask of an argument that is a sole range reference (not a huge range answered unbuilt); any other argument has no blank cells.

## Verification

- Unit tests of the rule in both directions (blank, empty text, errors, mixed shapes, empty input).
- Recorded cases: census old vs new over the goldens; the two SORT recordings per target newly match, none that matched fails.
- Old-vs-new differential over generated sheets (blanks, formula empty text, numbers, text, logicals, errors) across SORT/SORTBY with every order and by_col; each changed answer is a blank moved last. The generator and the property stay as a test.
- One spill checked in the demo.
