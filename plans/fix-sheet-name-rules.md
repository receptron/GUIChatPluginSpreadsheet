# fix: the reply names the sheet names Excel does not allow (#536)

## Problem

`presentSpreadsheet` accepts any sheet name. Names an agent writes for a period (`Q1/Q2`,
`Revenue: 2024`), long names and names in quotes are not allowed by Excel, and the View's Download to
Excel then fails with an alert (`XLSX.utils.book_append_sheet` throws). Two names differing only in
case (`Data`, `data`) are not allowed either; here each exact spelling reaches its own sheet.

## Rule

From Microsoft's "Rename a worksheet": a sheet name is not blank, has at most 31 characters, holds
none of `: \ / ? * [ ]`, does not begin or end with an apostrophe, is not `History` (in any case),
and no two names of a workbook are equal ignoring case.

## Where

- `src/core/sheetNameRules.ts` (new, pure): `sheetNameProblems(names)`, one sentence per sheet name
  that breaks a rule, saying which rule; and `sheetNameNote(problems)`, the reply's sentence.
- `src/core/plugin.ts`: `workbookNotes` adds the note, as it adds the formula-error note. The
  workbook is still created: a stored workbook with such a name keeps loading, and the agent is told
  to rename before the user downloads.

The rename itself is the agent's; nothing is renamed for it, since formulas name the sheets.

## Checks

- `tests/core/test_sheetNameRules.ts`: each rule both ways (a name just inside and just outside it),
  duplicates in case, and a generated property: a name `sheetNameProblems` accepts is accepted by
  the xlsx library's `book_append_sheet`, and one it rejects for characters, length or apostrophe is
  rejected by it.
- `tests/core/test_execute.ts`: the reply carries the note for a bad name and no note for good ones.
