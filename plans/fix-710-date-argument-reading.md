# fix: how the date functions read their arguments (#710, part of #680 row 15)

## Goal

Answer as Excel's recorded answers do where DAYS360, DATEDIF, WORKDAY(.INTL) and NETWORKDAYS(.INTL) read a date, a day count, the holidays or the weekend differently.

## Rules, each in one place

- **DAYS360 reads a date to the second** (`serialCalendar.ts`): the day of a serial whose time rounds to the next day is the next day. `serialMoment` already rounds so; DAYS360 takes its days through the same helper. DATEDIF, DAYS, NETWORKDAYS and WORKDAY's start truncate instead, as their recorded answers do (`=DATEDIF(0.9999999,10,"d")` is 10).
- **DAYS360 labels serial 0 as YEAR/MONTH/DAY do** (1900-01-00), not as the bond functions' day count does.
- **DATEDIF on whole days**: both dates' times dropped before the order is checked and before every unit counts ("YD" no longer counts the times). A date outside Excel's dates is #NUM!. An error as the unit is the answer.
- **DATEDIF "MD"**: the end's day minus the start's; when negative, plus the days of the month before the end's month (Excel's calendar, so February 1900 has 29). It can be negative or zero where a calendar would say otherwise; Microsoft's page warns of exactly that.
- **WORKDAY's day count is floored**, so a negative fraction steps one more day back; a positive one truncates as before.
- **Holidays** (`holidayArgument.ts`, pure): a blank is skipped, an error is the answer, a number is the date, text is read as a date argument (date text is that date, other text #VALUE!). A holiday outside Excel's dates is #NUM! in NETWORKDAYS as in WORKDAY.
- **An error as the .INTL weekend**: WORKDAY.INTL answers #NUM!, NETWORKDAYS.INTL #VALUE! (Mac 365 recordings).

## Out of scope

Digit text in setup cells (decided), empty arguments (#645), the 1904 system, WEEKDAY's rounding, logicals in holiday ranges of more than one cell (no recording).

## Verification

- Census over every golden that names these functions, old vs new: the cases newly matching, none newly failing.
- Old-vs-new differential over generated arguments for each touched function; every changed answer explained by one of the rules above. Generator and property kept as a test.
