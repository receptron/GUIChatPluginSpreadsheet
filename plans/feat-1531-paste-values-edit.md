# feat: pasteValues edit op (#1531)

Part of #1522.

## Problem

No edit turns formulas into their values. A cleaning pass written as formulas (`Clean!A1 = TRIM(Raw!A1)`)
cannot be frozen, so `deleteSheet Raw` turns every cleaned cell into `#REF!`; the agent cannot write the
values itself, since it cannot read them.

## Ground truth

Excel Paste Special > Values; Google Sheets API `CopyPasteRequest` with `pasteType: PASTE_VALUES`. Every cell
of the range must calculate, after the edit, to what `readCalculatedRange` gave before it.

## Design

- `{"op": "pasteValues", "range": "Clean!A1:F5000"}`. Each formula cell of the range, and each cell a
  formula's answer spills into, gets the value it calculates to; values written by hand are left alone.
- The cell keeps its style and gets the number format it shows in (the Excel download's `numberFormatOf`):
  its own, or the one its formula implies (a `DATE` result keeps showing as a date).
- A value the engine would not read back as itself is kept as a constant formula with no reference: an
  error as `=#N/A` (as an opened .xlsx keeps an error cell), and text that would read as a number, date or
  formula as `="1,200"`.
- Refused over part of a spilled answer (it would block the spill) or part of a legacy array formula (as a
  clear is); a whole array formula is dropped and its cells get their values.
- The cells written count as writes, so a conflict with another edit of the call is refused as usual. The
  calculation sees the workbook as the earlier edits of the call left it, as a sort does; the workbook's own
  functions are loaded for it.
- Rule in `src/core/pasteValuesEdit.ts` (pure); the op in `workbookEdits.ts`.

## Verification

- Pure tests of the value rule, the spill refusal and the cells written, normal and abnormal.
- Through `pluginCore.execute`: the issue's example (paste then deleteSheet Raw, no `#REF!`), refusals.
- Generated property with a printed seed: random workbooks, any accepted paste leaves every cell of the
  workbook calculating to what it did, `calculatedRange` of the range included, and no reference in the range.
