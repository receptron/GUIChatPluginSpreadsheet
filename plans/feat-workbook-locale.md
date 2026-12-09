# Workbook locale and date order (#1236)

Part of #1114.

## Problem

How an ambiguous date such as `03/04/2025` reads is decided by the viewer's browser locale in the View,
and month-first in every reply the agent gets. An agent cannot say "this workbook's dates are DD/MM" or
"this workbook writes numbers as 1.234,56". Google Sheets keeps a locale per spreadsheet; Excel takes it
from the machine.

## Design

- A top-level `settings: { locale?, dateOrder? }` on a create call and on an edit call (`path` + `edits`).
  `locale` is a BCP 47 tag (`"de-DE"`); `dateOrder` is `"DMY"` or `"MDY"`. An unknown or malformed value
  is refused with a sentence, nothing written.
- Stored on the first sheet as `settings` (the stored file stays an array of sheets, as `functions` and
  `names` are stored on sheets); the workbook's settings are the first sheet's that has them. Deleting
  that sheet carries them to its heir, as `functions` are carried (`withSheetDeleted`).
- Date order: `dateOrder`, else the locale's order (`prefersDayFirst`), else as now (the viewer's locale in
  the View, month-first in replies). It reaches the engine on each `SheetData` (`preferDDMMYYYY`), which
  overrides the calculation's own option, so VALUE, DATEVALUE, typed cells and every other date reading
  follow it in the reply, the View and the downloads alike.
- Number marks: the locale's decimal mark and group separator (from `Intl.NumberFormat`, Latin digits).
  - CSV import: the default for `csv.decimal` / `csv.thousands` (`csvOptionsOf`'s fallback).
  - Typed text cells: a stored text that is a bare number in the locale's marks (`1.234,5`) reads as that
    number, when the locale's marks differ from the formula language's (`.` and `,`). Text-format cells
    (`@`) stay text.
  - Formulas keep the formula language's marks (`1.5`, argument comma), as Excel and Sheets files store
    formulas; NUMBERVALUE reads explicit marks.
- The reply says which reading the settings give.

## Out of scope (recorded on #680)

- Number display in the locale's marks (`1.234,56` shown), and CSV export in them.
- VALUE and other text-to-number reading inside formulas in the locale's marks; percent and currency
  text in the locale's marks.
- Dotted dates (`31.12.2025`), time zone.
- SYSTEM_PROMPT guidance (proposed on #1274).

## Verification

- Pure rules tested both ways: settings reading, marks from `Intl` parts, typed-cell conversion, carry on
  delete.
- Old vs new over generated workbooks without settings: engine sheets and calculated values identical.
- The reply and the View read `03/04/2025` day-first with `dateOrder: "DMY"` whatever the viewer's locale.
