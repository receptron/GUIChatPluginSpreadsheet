# Profile flags total and subtotal rows inside the data (#1532)

Part of #1522.

## Problem

A CSV export ending in `Total,,70` loads as a data row. `profile` lists no problem for it, so any SUM or GROUPBY over the column counts the data twice.

## Rule (`src/core/totalRows.ts`, pure)

A data row is a total row when:

- none of its cells holds a formula (a formula total is the model, as `columnDirt` already treats it), and it holds at least one number that is not a date;
- each such number equals numpy's `nansum` of the same column over a segment above it, within floating rounding: the rows since the previous total row (a subtotal), or every data row above that is not a total row (a grand total); every column summed has at least two numbers in the segment, and not every sum is 0;
- and something beyond the arithmetic says so, because one coincidence (an id 3 under ids 1 and 2) is not enough: a text cell reads as a total label (`Total`, `Subtotal`, `Grand total`, `Sum`, `合計`, `小計`, `総計`), or two columns or more match, or the row leaves blank or text a column that holds a number in every row of the segment (the key a total row has no value for).

A label strengthens the signal but is not required.

## Reply

One problem line in the sheet's profile: `total rows inside the data (a SUM or GROUPBY over the column counts them twice): row 8 ("Total") is the sum of rows 2 to 7 in column C`, the first few named and the rest counted (`listedFew`).

## Verification

- Ground truth: `tests/tools/generate_total_rows_reference.py` (numpy 2.5.2 `np.nansum` and `np.isclose`) over generated tables from a fixed seed; the TypeScript rule must flag the same rows with the same segments.
- Old-vs-new: profiles of generated sheets without a total row are byte-identical to main.
- Both directions in unit tests: labelled and unlabelled totals, subtotals and a grand total, coincidences that must not be flagged, formulas, dates, empty and malformed input.
