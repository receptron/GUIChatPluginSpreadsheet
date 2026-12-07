# Trim-range references (#847)

Part of #680, row 2.

## Rule

Excel's trim-range reference is its range's TRIMRANGE call: a `.` before the `:` trims the leading blank rows and columns (mode 1), one after it the trailing ones (mode 2), both dots both (mode 3). Ends are two cells, two columns or two rows, perhaps with `$` and a sheet named on the first. TRIMRANGE's rule (`trimRange.ts`) already holds the rest: a formula cell is never blank, nothing held is `#REF!`, spilled cells hold their values.

## Changes

1. `src/engine/trimReferences.ts` (pure): a formula body with each trim reference written as `TRIMRANGE(range,mode,mode)`. Left as written: a reference continued by another `:` (a chain), ends of two kinds or off the grid, and a column end in a formula that binds names (LET, LAMBDA), as rangeChainBounds.ts does.
2. `calculator.ts` `readAsExcel`: the pass runs first, so every later pass sees an ordinary TRIMRANGE call.
3. `gridSizedReading.ts`: a whole column or row that is TRIMRANGE's range reads the grid's size when the TRIMRANGE call stands where a whole reference would (`ROWS(TRIMRANGE(A:A,1))`), so the edge it does not trim stays at the grid's end.
4. `trimRange.ts` / `referenceCalls.ts`: the trim scans only the part of the range inside the sheet's data (every cell past it is blank) and keeps the written edges it does not trim, so a grid-sized range costs no more than its data.

## Proof

- census2 over all four targets, old vs new.
- Differential over generated sheets × trim forms × readers: every trimmed reference on the new engine answers as the explicitly written trimmed rectangle on the old engine (an independent trim computed from the generated cells). Generator and property kept as a permanent test.
- Browser: `=SUM(A:.A)` on the demo updates when a cell below the data is filled.
