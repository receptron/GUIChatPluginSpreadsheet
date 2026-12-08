# Add, rename, delete and reorder sheets from the tab bar (#1105)

Part of #680.

## Goal

A person can manage sheets in the card as in Excel and Google Sheets: add one, rename one (every
formula that names it follows), delete one (references to it become `#REF!`), and drag a tab to
reorder. Every change is saved through `saveSpreadsheet` (`persistSheets`), as a cell edit is.

## Design

### Formula rewriting — `src/engine/sheetReferenceEdit.ts` (pure)

`withSheetChange(formula, home, change)` where `change` is `{ kind: "rename", sheet, to }` or
`{ kind: "delete", sheet }`, and `home.sheetNames` is the workbook's sheets in tab order before the
change. It reuses the reference reader from #1099 (`formulaReferenceSpans.ts`: `referenceAt`, and its
sheet-prefix reader `prefixAt`, exported for this), so the two edits read references the same way.

- Rename: every sheet prefix naming the sheet (any case, quoted or not, either end of a 3-D span) is
  written with the new name, quoted only when the new name needs it (`'Q1 data'!A1`, `'Jan:Q 1'!A1`).
  The quoting rule moves from `vue/excelFormulaPrinter.ts` to `engine/sheetNames.ts` so both use one.
- Delete: a reference whose single sheet is deleted becomes `#REF!` (the whole reference, as #1099
  writes a deleted range). A 3-D span loses the sheet: a deleted end moves one sheet inward in tab
  order (Microsoft: "Delete endpoints … Excel adjusts the calculation to accommodate the range of
  sheets between them"); a span left with one sheet is written as that sheet; a span whose both ends
  are the deleted sheet is `#REF!`. A middle sheet's deletion leaves the text alone.
- Text in quotes is never touched (`INDIRECT("Old!A1")` keeps naming the old sheet, as in Excel).
- Reorder rewrites nothing: a 3-D span is read by tab position, as Excel reads it.

### Workbook edits — `src/core/sheetEdit.ts` (pure)

`withSheetAdded`, `withSheetRenamed`, `withSheetDeleted`, `withSheetMoved`, and `newSheetName`
(`Sheet<n>`, first unused without case). Rename refuses a name `sheetNameProblem` rejects (the rules
of `sheetNameRules.ts`, plus a case-insensitive clash with another sheet). Delete refuses the last
sheet, and carries the deleted sheet's `functions` to a remaining sheet, since a workbook's functions
are workbook-wide. Formula rewriting over every cell of every sheet is shared with #1099's
`axisEdit.ts` through one helper. Conditional-format rule formulas (`formula`, and `value` / `value2`
written with `=`) are rewritten the same way (`conditionalFormatRewrite.ts`, shared with
`conditionalFormatShift.ts`).

### View

A `SheetTabs.vue` component: the tab bar is always shown; `+` adds a sheet after the active one;
double-click (or the tab menu's Rename) renames in place; the tab menu (right-click, or the `⋮` on the
active tab) offers Rename, Delete (after a confirm) and Move left/right; tabs can be dragged to reorder.
A refused rename shows why.

## Decisions (recommended option taken, recorded on #680)

- A deleted reference is written `#REF!` as a whole, not Excel's `#REF!A1`; both calculate `#REF!`,
  and this matches #1099.
- A new sheet goes after the active sheet and becomes active, as Excel's `+` does.
- The deleted sheet's functions move to the sheet before it (or the new first sheet).

## Verification

- Unit tests of the rewrite over generated formulas: quoted names, names needing quotes after a
  rename, 3-D spans, case-insensitive matches, text in quotes.
- Property: after a rename, every formula on every sheet calculates the same value.
- Property: after a delete, every formula that named the sheet reads `#REF!`; the others keep their
  value unless they read a 3-D span through it.
- Browser: add, rename, delete and reorder on the demo.
