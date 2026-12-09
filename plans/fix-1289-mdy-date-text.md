# Month-first workbooks read formula date text as en-US Excel does (#1289)

Part of #680.

## Problem

Formula date text with a numeric month is read as Mac ja-JP Excel reads it (#829) whenever the reading is not day-first. A workbook whose own date order is month first (#1236) therefore refuses `DATEVALUE("03/04/2025")`, which en-US Excel reads as 4 March.

## Rule

The engine gets a third date order besides day-first and its default: month first, as a workbook's settings give it.

- `monthFirstDates` on `SheetData` and `CalculateOptions`, carried into the evaluation context and into `DateReading`.
- In the month-first order the ja-JP numeric-date reader (`numericDateReading`) is skipped, so the en-US readers decide.
- The workbook's order is month first when its `dateOrder` is `MDY`, or, with no `dateOrder`, when its locale is a month-first English one (`en-US`, `en-CA`, `en-PH`, bare `en`). Year-first locales (ja, zh, ko) keep the default reading, which is the year-first one.

## Unchanged

- The default reading (no settings) and the day-first reading: proved by running old and new side by side over generated date text.
- Typed cells: their reader takes no date-order flag beyond day-first.

## Verification

- The recorded Mac en-US answers for date text (datevalue/timevalue, VALUE's date recogniser, locale profile goldens) under the month-first order, old vs new.
- Generated differential: old vs new on the default and day-first orders, every answer equal; the generator and the property kept as a test.
