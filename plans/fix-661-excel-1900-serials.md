# fix: number dates before 1900-03-01 as Excel does (#661)

## Decision

The maintainer decided (#661) to follow Excel's 1900 date system, its fictitious 1900-02-29 included:
serial 0 is "1900-01-00", 1 is 1900-01-01, 59 is 1900-02-28, 60 is 1900-02-29 and 61 is 1900-03-01.
From 61 on nothing changes. This reverses c2ae160, which kept the real calendar.

## Design

One pure module, `src/engine/serialCalendar.ts`, owns every conversion between a serial and a
calendar day. Integer arithmetic (Hinnant's days-from-civil), no `Date`, so it serves the
ETS calendar's large serials too.

- `serialFromCivil(year, month, day)`: months roll into years, then the day is added to the serial
  of the month's first day. Adding in serial space makes 1900-02-29 a day, so `DATE(1900,3,0)` and
  `DATE(1900,2,29)` are both 60, as Excel records.
- `civilFromSerial(serial)`: 60 is `{1900, 2, 29}`, 0 is `{1900, 1, 0}`, below 60 one day later on
  the real calendar than the same number from 61 on. This is the label YEAR/MONTH/DAY/TEXT show.
- `dayCountCivil(serial)`: the same, except that serial 0 is 1899-12-31, as DAYS360 and the bond
  functions read it (`DAYS360(,5)` is 5, and DISC with settlement 0 counts 1900 as 365 days).
- `isExcelCalendarDay(y, m, d)`: a real day, or 1900-02-29.
- `excelDaysInMonth(y, m)`: February 1900 has 29 days.
- `serialMoment(serial)`: the calendar day, Excel's weekday (counted off the serial, so serial 1
  is a Sunday) and the clock, for YEAR/MONTH/DAY/HOUR…, TEXT and the card.

`date-utils.ts` keeps the name lists and `dateToSerial` (for NOW/TODAY), which goes through the
module; `serialToDate` is removed, since a `Date` cannot hold 1900-02-29.

## Which calendar each function uses (Excel's answers, formulon goldens and IronCalc)

- Labels on Excel's calendar: DATE, DATEVALUE and typed date text (1900-02-29 accepted), YEAR,
  MONTH, DAY, TEXT and the card's display, DAYS360 (59→60 and 60→61 are each 1 day), DATEDIF's
  units.
- Weekdays off the serial: WEEKDAY, WEEKNUM, ISOWEEKNUM, WORKDAY, NETWORKDAYS, and `ddd`/`dddd`.
- Gregorian month lengths: EDATE, EOMONTH (February 1900 ends on the 28th, serial 59), and
  YEARFRAC's year lengths and basis-0 end-of-February rule, and the bond functions' actual/actual
  year length.
- ETS keeps its own real-calendar epoch (formulon steps ETS timelines without the 1900-02-29), on
  the module's days-from-civil helpers. A result before 1900-01-01 is #NUM!
  (`EOMONTH(0,-1)`).

## Excel download

`excelDateSerial` in `src/vue/xlsxCells.ts` (#650) goes: engine and file now number alike.
The plugin does not read .xlsx files.

## Tests

- `tests/engine/test_serialCalendar.ts` is rewritten for Excel's numbering, with the module tested
  both ways over a wide range around the boundary, and against the old real-calendar conversion
  from 61 on.
- A fixture of Excel's recorded answers for serials 0–61 with a test that runs it.
- Each existing test pinning the old numbering is updated and listed in the PR.

## Verification

- Old and new engines over generated formulas (`tests/engine/formulaGenerator.ts`) and date-heavy
  inputs: every changed answer must involve a serial below 61.
- The formulon golden suites before and after: no case that passed may fail.
- The card in a browser for `=DATE(1900,2,28)` and `=DATE(1900,3,1)`, and a downloaded file read
  with openpyxl.

## Left out

- DATEDIF "MD" over a month end (`DATEDIF(DATE(1900,1,31),DATE(1900,3,1),"MD")` is -1 in Excel):
  Excel's rule differs from the engine's for every year, not just 1900; out of scope here.
- Coupon periods starting before 1900: Excel answers them by a rule the engine does not follow
  (`COUPDAYS(1,DATE(1900,6,15),2,1)` is 182); the engine counts from the real date. Those cases fail
  before and after, except one the real calendar happened to answer, which now misses by the phantom day.
