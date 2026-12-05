# feat: an error cell is drawn as an error and says why on hover (#566)

Part of #557.

## Problem

A formula cell whose value is an error showed `#DIV/0!` or `#N/A` as plain text. To learn why, a person opened the cell, read its formula and followed its references by hand. Excel and Sheets both mark such a cell and explain it on hover.

The View could not tell an error from text: the engine's display pass turns every error value into its code as a string, so `=1/0` and `="#DIV/0!"` both arrive as `"#DIV/0!"`.

## Change

- `src/engine/errorPositions.ts` (new, pure): `errorPositionsOf(calculated)` lists the cells holding error values.
- `src/engine/calculator.ts` and `types.ts`: a formatted calculation reads that list before its display pass and returns it as `errorPositions`. Spilled cells and circular cells are included. A calculation with `skipFormatting` keeps its error values, so it has no such list.
- `src/core/errorOrigins.ts`: `errorOriginOf(cells)` returns the map from each erroring cell to the cell its error starts from. `errorOrigins` already built this map and now counts it. This is a behaviour-preserving extraction: a differential run of the old file beside the new one over generated cell sets gave identical results. The kept property is in `test_errorOrigins.ts`.
- `src/vue/errorCells.ts` (new, pure):
  - `errorMarks` gives each error cell its tooltip: what the code means, the cell's formula, and the cell its error comes from, when that is another cell on the sheet.
  - `withErrorMarks` puts `class="ss-error"` and the escaped `title` on those cells of the rendered table.
- `src/lang/*`: `errorMeanings` for every error code, and `errorFrom`, in all eight languages.
- `src/vue/useRenderedTable.ts` and `View.vue`: the table is rendered with the marks, in the View's language.
- `src/vue/viewClasses.ts`: an error cell gets the error colours (light and dark). The editing and referenced highlights still win.

## Scope left out

The origin walk knows only the shown sheet's error cells, since the View calculates the shown sheet. An error that starts on another sheet is not traced there. The tooltip then names no origin, and the formula shows the reference. It never names a wrong one.

## Tests

- `tests/engine/test_errorPositions.ts`: calculated, spilled and circular errors are listed, and text that spells an error is not. An unformatted calculation has no list.
- `tests/vue/test_errorCells.ts`: covers
  - tooltips, including the walk past an intermediate cell, a spilled cell, another sheet, and Japanese;
  - every language has every code;
  - attribute escaping;
  - marks only where cells exist, with headings left alone.
- `tests/core/test_errorOrigins.ts`: generated cell sets. Each cell maps to an origin that maps to itself and has its code, and `errorOrigins` counts exactly that map.
