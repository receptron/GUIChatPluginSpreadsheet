# The fill `*x` in format codes (#279)

## Problem

A code holding the fill `*x` (x repeated to fill the column width) was declined: `=TEXT(1234.5,"$* #,##0.00")` answered `1234.5`, and Excel's accounting format `_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)` fell back to the bare number in TEXT and to the display's own reading in a cell (`-$1,234.50` for a negative, where the code writes brackets). In a text section the `*` was written literally (`=TEXT("ab","@*.")` was `ab*.`).

## Decision

Neither TEXT's answer nor the engine's cell display has a column width, so x is written once, as `_x` already writes one space. The issue's open question (once, or not at all) is answered by "once"; it is listed for checking in real Excel.

## Plan

- `formatSections.ts` `tokenAt`: `*x` is a literal token whose text is x, like `\x`. Every reader built on the tokens (number sections, date codes through `plainCode`, the text section, the cell display) then writes it once. An `*` that ends the code writes nothing.
- `numberLayout.ts` keeps declining a bare `*`: TEXT hands it codes with literals already marked, so the fill never reaches it, and the pure reader standing alone still refuses one.
- Old tests that pinned the fill as declined are updated.

## Tests

`tests/engine/test_fillCharacter.ts`: Excel's accounting format in every section, fills before, after and inside number, date and text sections, quoted and escaped asterisks, the cell display, and a generated check that a code with `*x` answers as the same code with `\x`, in TEXT and the display.
