# Paste Google Sheets formulas as formulas (#1322)

Part of #1114.

## Problem

A paste from Google Sheets writes each formula cell's value. Sheets puts the formula on the clipboard HTML as
`data-sheets-formula`, in relative R1C1 notation; the engine has no converter from R1C1 to A1.

## Plan

1. `src/engine/r1c1Formula.ts` (pure): an R1C1 formula as A1 text relative to a given cell, following Excel's documented grammar.
   - `R2C3` absolute, `R[-1]C[2]` relative, mixed; a bare `R` / `C` is the current row / column (offset 0).
   - Whole rows and columns: `R2` → `$2:$2`, `C[1]` → relative column; `R[1]:R[2]` paired into one range.
   - Sheet prefixes (`Data!`, `'My data'!`, `Jan:Mar!`) are kept as written; quoted text and quoted sheet names are never read.
   - A bracketed run that is not part of an R1C1 reference (an external workbook `[1]`, a structured reference) is copied.
   - A relative reference that lands off the grid becomes `#REF!` (its prefix kept, `Data!#REF!`), as a copied formula's does.
   - An absolute part off the grid (`R0C1`, `C16385`) is no reference Excel writes: the conversion fails (null).
   - A word that does not read whole as an R1C1 reference (`R1C1X`, `ROUND`, `RCX`) is left alone; one that does is a
     reference, as Excel refuses names like `R1C` and the engine reads them as #NAME?.
2. `clipboardCells.ts`: a Sheets cell with `data-sheets-formula` pastes as a formula carrying its R1C1 text and its value as
   fallback; `cellPaste.ts` converts it relative to the cell each lands on, the value written when conversion fails.
3. Excel's `x:fmla`: the fragment names no source cell (no address in the HTML, `<!--StartFragment-->` only), so its A1
   formulas cannot be moved; values stay.
4. `INDIRECT(text, FALSE)` already reads R1C1 text (`referenceArithmetic.ts`), with Excel's wrap-round past the grid edge,
   which differs from a moved formula's `#REF!`; nothing to change.

## Tests

- Unit tests both ways for the converter (each rule above, and its refusals).
- Round trip over generated formulas (the formula AST generator): print A1, write the same tree as R1C1 relative to a
  random cell, convert back, compare whole.
- Differential against INDIRECT's existing R1C1 reader for in-grid references.
- Paste tests: Sheets fragment formula lands converted, falls back to value when conversion fails.
