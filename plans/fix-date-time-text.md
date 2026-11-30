# fix: date and time functions read a time written as text (#299)

`dateArgument`, the reader every date and time function uses, read text through
`dateSerialFromText`, which knows dates only, so `=HOUR("7/18/2011 7:45")` (Microsoft's example)
and a cell holding `12:45` were `#VALUE!`.

Change (`timeText.ts`):
- `dateTimeValueOf(text, reading)`: a time, alone or after a date, as one serial. It was VALUE's
  private `dateTimeOfText`.
- `dateTimeArgument(value, reading)`: a date as text first (as before), then a date and time, then
  what `dateArgument` reads.
- `readingNow` gives the year a date without one falls in.

date.ts, day-count.ts and calendar.ts read their date arguments through it, and VALUE uses
`dateTimeValueOf`.

Verification: a differential of the old reader against the new over generated values (numbers,
logicals, errors, date texts with and without times). Every difference is text holding a time that
was `#VALUE!`. Tests: `tests/engine/test_dateTimeText.ts`.
