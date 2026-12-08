# fix: a computed logical as WORKDAY / NETWORKDAYS holidays (#1077)

Part of #681 and #680.

## Problem

`=WORKDAY(1,5,TRUE)` and a cell holding TRUE as holidays answer `#VALUE!`, as Excel records. A logical produced by a
call (`=WORKDAY(1,5,IF(TRUE,TRUE,FALSE))`, `=NETWORKDAYS(1,30,NOT(FALSE))`) goes through as a date (TRUE as 1). The
ToolPak read-ahead does not evaluate a computed argument in a place that takes an array, because it may be a whole
array computed for nothing.

## Decision (no recording; recommended option, recorded on #680)

A holidays argument that is one value, not a range or an array, answers `#VALUE!` when it is a logical, however it
is produced. A logical inside a range or an array of holidays stays "no holiday", as now.

## Change

`refusesHolidayValue` (pure, `src/engine/holidayArgument.ts`) and the one-value branch of `holidaysArg` in
`src/engine/functions/calendar.ts`, which already reads that value alone. Earlier arguments are read first, so their
errors still win.

## Verification

- Tests: the computed logical for all four functions, the recorded written/cell cases unchanged, a range or array
  holding a logical, a number, date text and an error unchanged; the pure rule both ways.
- Old/new differential over generated holidays arguments: every changed answer is a one-value logical, now `#VALUE!`.
- Census of the datetime goldens: none lost.
