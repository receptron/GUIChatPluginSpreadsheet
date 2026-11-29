# feat: WEEKNUM and ISOWEEKNUM (#243)

Both were #NAME?.

- `date-calendar.ts` (pure, beside WEEKDAY's rule): `weekNumberOf` counts weeks from the one
  holding 1 January, each week starting on the day the return type names (WEEKDAY's types 1, 2 and
  11–17), type 21 being the ISO week; any other type, or a serial outside Excel's dates, is #NUM!.
  `isoWeekNumberOf` puts a week, Monday to Sunday, in the year its Thursday is in.
- `functions/calendar.ts`: WEEKDAY and WEEKNUM share the handler that reads a date and an
  optional return type; ISOWEEKNUM reads a date. Dates are read as the other date functions read
  them.

Verification: `tests/engine/test_weekNumbers.ts`; its generated checks walk day by day from
random dates and test the definitions (WEEKNUM moves on only on the week's first day and starts
again on 1 January; an ISO week moves on only on a Monday, and a Thursday's ISO week is its day
of the year counted in sevens).
