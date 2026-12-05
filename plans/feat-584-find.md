# feat: find cells by their text or formula (#584)

Part of #557.

## Problem

The browser's own find was the only way to look for something in the card. It cannot see formulas, which are not on the page. A person checking where an agent used `VLOOKUP` or read `Sheet2` opened cells one by one.

## Change

- `src/vue/findCells.ts` (new, pure):
  - `findMatches` lists, in reading order, the cells whose shown text or formula holds the query, ignoring case. The query is plain text, not a pattern. The formula is read from the stored `{ v }` form or a bare `"=…"`.
  - `stepMatch` steps forward or back, wrapping around.
- `src/vue/revealCell.ts` (new, pure): `visibleSpan` and `revealDelta` work out how far the table's own scroll area moves to show a cell. That is past the sticky headings and inside the card's scroll area. The browser's `scrollIntoView` also scrolled the page, which carried the find box being typed in out of view, so it is not used.
- `src/vue/useActiveCalculation.ts` (new): the shown sheet's raw values, its shown text and its stored cells, each a lazy `computed`. The selection, copy and find now share these instead of each calculating on its own.
- `src/vue/useFind.ts` (new): the query, its matches, the current one, and stepping. The text is read only while there is a query.
- `src/vue/useCellSelection.ts`: takes the shared values and text.
- `src/vue/cellHighlights.ts`: `highlightFound` marks the matches and the current one, and they are cleared with the other highlights.
- `src/vue/View.vue`:
  - A find box sits in the title row, with "n of m" or "No match".
  - Enter goes to the next match and Shift+Enter to the previous. Escape clears.
  - Matches are drawn whether or not the cell editor is open. The current match is scrolled into view.
- `src/lang/*`: `find`, `findPosition` and `findNoMatch` in all eight languages.
- `src/style.css` and `src/vue/viewClasses.ts`: the match colours in light and dark, and the find box's classes.

## Tests

- `tests/vue/test_findCells.ts` covers:
  - text, case, reading order and formatted text;
  - formulas in both stored forms;
  - spilled values;
  - an empty query, no match and empty sheets;
  - pattern characters taken as text;
  - stepping and wrapping, including with no matches.
- `tests/vue/test_revealCell.ts`: sticky cover, clipping areas, a cell already shown, before, after, and larger than the view.
- `tests/vue/test_cellHighlights.ts`: matches and the current one are marked, cells the table lacks are skipped, the marks are cleared, and nothing is done without a container or matches.

## Verified in the real View

The demo was driven in headless Chromium, in light and dark, on a sheet taller than its card:
- "APPLE" marked the eight "Apple" cells, reading "1 of 8".
- Shift+Enter went to the last match, scrolled to just above the card's bottom edge. Enter wrapped to the first match, just below the sticky first row. The page itself did not scroll.
- "vlookup" found the three cells whose formulas use it, though their text shows only numbers.
- "zzz" read "No match". Switching sheets searched the new sheet. Escape emptied the box and cleared the marks.
- Selection and copy, driven again after they moved onto the shared calculation, gave the same results as before.
- There were no console errors.
