# fix: R1C1 converter reads a range end as a 3-D span's first sheet (#1342)

## Problem

`r1c1FormulaToA1` leaves an R1C1 end untranslated when it sits in the middle of a range chain and the next end
carries a sheet prefix: `=R1C1:R2C2:'Q'!R3C3` came out `=$A$1:R2C2:'Q'!$C$3`.

## Root cause

`pairedEnd` tries the text after `:` first as a sheet prefix. `sheetPrefixLength` let any bare word open a 3-D span,
so `R2C2:'Q'!` read as the prefix of a span from sheet `R2C2` to sheet `Q`, and `R2C2` was copied as a sheet name.
Letter case plays no part; the generated round trip hit it rarely because it needs an R1C1 end in the middle of a chain
followed by a sheet-prefixed end of the same kind.

## Rule

A word that reads as an R1C1 end opens no 3-D span, as Excel quotes a sheet named so (`'R2C2:Q'!`). This mirrors the A1
parser, where only a word that is not a cell opens a span (`opensSpan` in `excelFormulaReferences.ts`).

## Family covered

- Ends: cells (absolute, relative, bare `RC`), whole rows and whole columns, any letter case.
- Position: the second end of a pair, and any later end of a longer chain.
- What follows: a bare, quoted, 3-D bare and 3-D quoted sheet prefix.
- Left as before: a real 3-D span (`Jan:Mar!`), a word that only looks like a reference (`R1C1X:Mar!`), a quoted name
  that reads as a reference, a span whose second name reads as a reference.

## Tests

- Unit cases for every row above, both directions.
- A generated chain test: chains of cells and row/column pairs, each end perhaps on a sheet, written in R1C1 from a
  random cell and converted back.
- The existing round trip run over many seeds, old and new converters side by side.
