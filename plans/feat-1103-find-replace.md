# feat: find and replace in the View (#1103)

Part of #680 (View row). Builds on the undo history of #1098.

## Problem

The View finds text or formulas and steps through the matches, but cannot replace them. A person correcting a label, or a reference in many formulas, edits each cell by hand.

## Change

- `src/vue/findCells.ts`:
  - `MatchOptions` adds match case and entire cell. `textHolds` is the one test both the find box and replace use. With the options off, find matches exactly as before.
  - `indexAfter` gives the first match after a cell, so a find goes on from a replaced cell.
  - `findMatches(..., inContents)` matches by what a cell stores alone (`storedTextOf`), the text replace changes.
- `src/vue/textOccurrences.ts` (new, pure): where a query occurs in a text, found the way the find box matches it (the whole text lowered) and mapped back to the text's own positions. A character whose lowered form is longer (`İ`) is covered whole by a match touching any part of it, so replace changes every cell find matches.
- `src/vue/replaceCells.ts` (new, pure):
  - `replacedText` replaces every occurrence, left to right. The query and the replacement are text, not patterns.
  - `replacedCell` replaces in what a cell stores: a constant's text, or a formula. This is how Excel's Replace works, on a cell's contents rather than the value a formula shows. The cell's format and style are kept. A number stays a number while it reads as one, and a logical stays a logical while it is TRUE or FALSE.
  - A formula the replace would leave unreadable to Excel's grammar is refused and counted. So is one it would take out of Excel's reach (`=SUM(A1 1)`, or a function Excel lacks), checked with the same rule the Excel download uses. A formula already out of Excel's reach (LET, a Sheets function) is held to the grammar only, and one that could not be read before is not refused.
  - `replacedInSheet` replaces in a list of cells of one sheet.
- `src/vue/useFind.ts`: the options, `inContents` (on while the replace bar is open), and `goOnAfter` to keep the find's place across the recalculations a replace's save brings.
- `src/vue/useReplace.ts` (new): Replace (the current match, then on to the next) and Replace all (every match find shows). Each is saved through the edit history's `saveEdit`, so it goes to the host with `baseVersion` and is undone in one step.
- `src/vue/View.vue`:
  - A toggle beside find shows the replace bar: the replacement text, Replace, Replace all, Match case, Entire cell, and a count of what the last replace did.
  - Closing the bar turns the options off.
  - An open cell editor reads its cell again after a replace.
- `src/lang/*`: the bar's labels and the count.
- `tests/vue/fakeSheetHost.ts`: the fake host from the undo test, shared by both composable tests.

## Decisions (recommended option taken, recorded on #680)

- Replace works on stored contents, as Excel's does: constants and formulas, never a formula's shown result. There is no separate "look in values" choice.
- While the replace bar is open, find also matches stored contents only, as Excel's Replace looks only in formulas, so every match shown can be replaced. A formula showing `3` is not found by `3` then; closing the bar finds by the shown text again.
- A replace that takes an Excel-readable formula out of Excel's reach is refused, even into a function this engine has (`SUM` to `SPLIT`). The workbook's Excel download would otherwise lose that formula without a word.
- Replace all covers the matches find shows: the shown sheet, and not the rows a filter hides.
- No keyboard shortcut opens the bar. Ctrl+H is the browser's history in some browsers.
- The options live in the bar and are reset when it closes, so a hidden option never narrows the find.

## Tests

- `tests/vue/test_textOccurrences.ts`: overlap, case, `İ`, sigma and characters outside the BMP. A generated property checks that a text has occurrences exactly when find matches it, and that they are in order and inside the text.
- `tests/vue/test_replaceCells.ts` covers the text rule and each kind of stored value. It also covers refused formulas, text that becomes a formula, sheet-wide counts, and the input sheets left untouched. A generated property (seed printed, `REPLACE_CELLS_SEED` to replay) checks the text rule against a plain walk over the text. It also checks that a replace happens exactly when find matches.
- `tests/vue/test_findCells.ts`: the options, `indexAfter`, `storedTextOf` and finding in contents; a generated property in `test_replaceCells.ts` checks that find in contents finds exactly the cells replace can act on. With the options off, the new `findMatches` was run against the old one over generated sheets, and they gave the same answers.
- `tests/vue/useReplace.test.ts` (vitest, fake host):
  - Replace all saves the file and undoes in one step;
  - the match case and entire cell options;
  - formulas replaced, or refused and counted;
  - Replace goes on to the next match;
  - nothing is saved without a match.
- Browser check on the demo: the bar, Replace, Replace all, the options, undo of a replace.
