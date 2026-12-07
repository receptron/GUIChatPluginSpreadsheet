# ADDRESS sheet-name quoting (#856, part of #680)

## Problem

ADDRESS quotes a sheet name that merely begins like a reference (`A0`, `XFE01`, `Z1S1`) and leaves TRUE / FALSE bare. Excel decides on the whole name.

## Rule (from the `sheet_name_quoting` recordings)

Quoted when any holds:
- the name is not a bare run: letters of any script, digits, `_`, `.`, not opening with a digit or `.` (the reader's `UNQUOTED_SHEET_NAME`; U+3000 is outside it, as in Mac ja-JP);
- the whole name is a cell reference by `isCellReferenceName` (A1 inside the grid, zero padding counting; R1C1 with a number or `RC`);
- the whole name is `R` or `C`, or `R<n>K<n>`;
- the name is TRUE or FALSE, any case.

A `'` inside is doubled. ADDRESS uses this rule in both reference styles.

## Approach

- `src/engine/sheetNameQuoting.ts`: the pure rules. `quotedSheetName` for ADDRESS; `quotedSheetNameAfterBook` for CELL("address").
- CELL("address") does not share ADDRESS's rule. Excel writes the book before the sheet there (`[Book1]A1!$A$1`), where no name reads as a reference, so it quotes only a name outside the bare run. The engine writes no book; it writes the sheet as Excel does after one. The engine's INDIRECT reads either form back.
- Locale splits follow Mac ja-JP: other locales' boolean names and R1C1 letters stay bare.

## Verification

- census2 old against new over the touched goldens.
- Old against new over generated sheet names; every changed answer explained by the rule.
- The CELL("address") recordings, with the book name taken off, old against new.
- A permanent test: the generator and the property (a name that only begins like a reference is bare; unquoting gives the name back; ADDRESS's text, then CELL's, reads back to the sheet through INDIRECT).
