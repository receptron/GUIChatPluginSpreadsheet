# GCD, LCM and MULTINOMIAL read values as Excel does (#451)

## Ground truth

IronCalc's test workbooks `xlsx/tests/calc_tests/MATH_AND_TRIGONOMETRY/GCD_LCM.xlsx` and
`MULTINOMIAL.xlsx` were saved by Excel (calcChain.xml, Excel's app properties). Their cached values
are Excel's answers for these functions over a two-cell range, the same cells as separate arguments,
and arrays.

## What Excel does

- A number is itself and numeric text is its number, wherever it comes from: an argument, a cell of
  a range or an element of an array.
- Other text, empty text included, is #VALUE!, as is a logical value.
- A blank cell inside a range is 0, so `LCM` of a range holding a blank is 0.
- A reference to one blank cell is left out. When nothing is left, the answer is #VALUE!.
- An error is the answer.

## Change

- `src/engine/functions/wholeNumberReading.ts` (pure): reads one value, and turns a list into its
  numbers or the first error.
- `src/engine/functions/statistical.ts`: `overWholeNumbers` collects the arguments with the raw range
  read, which gives 0 for a blank cell and "" for empty text, leaving out references to one blank
  cell.
- `src/engine/functions/more-mathematical.ts`: GCD, LCM and MULTINOMIAL use it.

## Left alone

Text such as `" 2024-01-10 "`, which a formula answers, becomes a date in its cell. Excel's recorded
answer is #VALUE!. That is the cell's reading, not these functions', so it is not changed here.
