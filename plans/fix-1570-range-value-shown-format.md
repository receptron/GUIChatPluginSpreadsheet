# A formatted spill reads as text in a calculated range (#1570)

## Problem

The generated pasteValues property in `tests/core/test_pasteValuesEdit.ts` fails for some seeds: after pasting values over `=SEQUENCE(2,2)` formatted `0.00`, `calculatedRange` reads the spilled cells as `2`, `3`, `4` where it read `'2.00'`, `'3.00'`, `'4.00'` before.

The paste is right: every pasted cell keeps the format it was shown in (`{ v: 2, f: "0.00" }`). The range read is wrong. `rangeCellValue` keeps a number as a number when a number format turned it into text, but it looks only at the cell's own stored format. A spilled cell has none: it shows in its anchor's format, so its number comes back as the label `'2.00'` while the anchor itself reads `1`. A formula whose leading call implies a format (`=TO_DOLLARS(5)`, `=TO_PERCENT(SEQUENCE(2))`) reads as text the same way.

## Approach

- Move the rule "the format a formula or spilled cell shows in" (now private in `pasteValuesEdit.ts`) into its own pure file, `src/core/shownCellFormat.ts`, used by both pasteValues and `calculatedRange`.
- `calculatedRange` passes `rangeCellValue` the format each cell shows in: for a formula or spilled cell, that rule; for any other cell, its own format, as before.
- Cells with no formula and no spill keep their current reading (typed text such as `"1,200"` stays a label): out of scope here.

## Verification

- The reported seed, and a wide seed sweep of the property, before and after.
- Old against new `calculatedRange` over generated workbooks: every changed answer is a number shown through a non-date format that the old code returned as text.
- Tests for the new rule in both directions, and `rangeCellValue` / `calculatedRange` cases for a formatted spill and an implied format.
