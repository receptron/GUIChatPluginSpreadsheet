# fix: cap how many problems a note lists (#1220)

Part of #680. Sibling of #1207, which cut each quoted value.

## Problem

Three notes list every problem they find, so the reply grows with how many were written:
merges refused on a sheet, sheet names Excel does not allow, and, within one pivot, the fields its
source's header row lacks.

## Rule

`listedFew(items, separator)` in `src/core/listedFew.ts` (pure): the first `ERROR_SAMPLES` items,
then `, and N more`, as the style, conditional-format and pivot notes already say it. The three
lists go through it; each item is already cut by `cutText`.

## Left out

- One sentence per sheet in the merge note: that grows with the sheets of the workbook.

## Tests

`tests/core/test_listedFew.ts`: empty, one, at the limit, past it, the separator; and through
`executeSpreadsheet`, many refused merges, many disallowed sheet names and many missing pivot fields
give a reply that does not grow with their number.
