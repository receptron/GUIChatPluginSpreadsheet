# Calculated values of ranges in the reply (#1523)

Part of #1522.

## Problem

A saved workbook holds formulas, not results. An agent that built a summary or a dashboard can read its numbers only through `explain`, which takes a few cells and gives a spill's anchor alone. `readCalculatedRange` (`src/core/rangeValues.ts`) already calculates a range, but only as a library export.

## Change

- A new optional tool field `values`: a list of ranges (`["Dash!A1:C10", "Summary!B2:B20"]`), on a create and on an edit with `path`.
- Each range is calculated by `calculatedRange`, the function `readCalculatedRange` runs, so the reply equals it cell for cell. Google Sheets' `spreadsheets.values.get` is the model: rows of values, trailing empty rows and columns dropped.
- The reply gives `Dash!A1:B4 = [["E",40],["N",40],["W",70]]`, one line per range, JSON rows a program can parse.
- Bounds, as `explain` bounds its cells: at most a few ranges a reply (the rest counted, listedFew), and a cell budget per range; a range past it shows its first rows and names the range to ask for next.
- A range that cannot be read (malformed, an unknown sheet, past `MAX_RANGE_CELLS`) is answered with the reason, not silence. A `values` that is not a list of texts is answered as the other asked fields are.
- Long texts are cut as every quoted text in a reply is (`cutText`).

## Rules in their own files

- `src/core/rangeValuesText.ts` (pure): trimming, the cell budget, the line's text.
- `src/core/rangeValuesNote.ts`: runs `calculatedRange` for each range and builds the note.

## Verification

- Without `values`, every reply is byte-identical to main: an old-vs-new harness over generated calls (create and edit, every other asked field).
- With `values`, the JSON parsed back from the reply equals `readCalculatedRange` on the saved file, over generated workbooks (property test with a printed seed).
- Real entry point: `pluginCore.execute` for a create and an edit, a good range and refused ones.
