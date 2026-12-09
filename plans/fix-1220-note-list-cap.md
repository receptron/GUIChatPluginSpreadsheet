# fix: cap how many problems and sheets a note lists (#1220, #1255)

Part of #680. Sibling of #1207, which cut each quoted value.

## Problem

- #1220: three notes list every problem they find, so the reply grows with how many were written:
  merges refused on a sheet, sheet names Excel does not allow, and, within one pivot, the fields its
  source's header row lacks. The "Invalid sheets" error lists every bad sheet the same way.
- #1255: three notes say one sentence per sheet, so the reply grows with the workbook: sheets loaded
  from CSV, an opened .xlsx (its sheet summary and its cut-sheet sentences), and merges per sheet.

## Rule

One rule in `src/core/listedFew.ts` (pure):

- `listedFew(items, separator, limit?, more?)`: the first `limit` items (default `ERROR_SAMPLES`),
  then `, and N more`, or what `more` says of the rest.
- `sheetSentences(sentences, more)`: `listedFew` over the non-empty per-sheet sentences, joined
  with nothing; `more` says how many further sheets had the same to say.

The merge note's covered-cell list and the .xlsx note's name lists keep their own limit of ten,
now through `listedFew`; each item is already cut by `cutText` / `cutJson`.

## Tests

`tests/core/test_listedFew.ts`: both helpers on empty, one, at the limit, past it, empty sentences;
and through `executeSpreadsheet` / `xlsxImportNote`, many refused merges, disallowed sheet names,
missing pivot fields, CSV sheets, sheets with refused merges and opened sheets give a reply that does
not grow with their number.
