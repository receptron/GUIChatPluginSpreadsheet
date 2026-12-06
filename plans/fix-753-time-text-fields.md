# Time text: a field past its range, fractions of a second, `h:` and `m:s.f`

Part of #680 (row 1 of the census refresh). Part of #685. Issue #753.

## Rule (from Excel's recorded answers)

- A clock time is `h:mm`, `h:mm:ss(.f)`, `h:` (an hour), `m:ss.f` (minutes and seconds) or `h AM`.
- One field may pass its range (hour past 23, minute or second past 59); two may not; none may with AM / PM.
- An hour has up to four digits (so at most 9999); a field of three or four digits must be at least 100.
- A fraction of a second rounds half up to the millisecond and carries into the day.
- Spaces may stand around a colon; a `-` may follow a time without AM / PM.
- A time is a serial that may pass a day: TIMEVALUE keeps its fraction, DATEVALUE the whole days of date plus time, VALUE and arithmetic the sum.
- DATEVALUE of a time alone is its whole days (0 below a day); TIMEVALUE of a date alone is 0.

## Design

- `src/engine/clockText.ts` (pure): `clockAtEnd(text)` gives the milliseconds of the clock time at the end of the text and the text before it.
- `src/engine/timeText.ts`: `splitTime` uses it; `dateValueOf`, `timeValueOf` and `dateTimeValueOf` share `datedTime` (date before the time, or 0, and the time serial).
- Typed cell input does not go through these readers and is unchanged.

## Left for later (other sub-rules of #685)

`1:30.5:00`, a time before a date (`1:30 1/2`), a date after a date and time (`2026/1/1 1:30 1/2`), percent position, currencies, written-date commas and spaces, NUMBERVALUE separators.

## Verification

- Census old against new over every recorded case; generated old-against-new differential over VALUE, DATEVALUE, TIMEVALUE, `"…"+0`, COUNTIF and SUMIF criteria.
- `tests/engine/test_clockText.ts` (both directions plus generated property), recorded cases added to `tests/engine/fixtures/text-value-reading-excel.json`.
