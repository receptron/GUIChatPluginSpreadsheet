# feat: DATEVALUE and TIMEVALUE (#241)

Both were #NAME?. They turn a date or a time written as text into a number, which a sheet built
from CSV text or written by a model needs.

- `timeText.ts` (pure): `timeValueOf` reads a time at the end of the text — `h:mm`, `h:mm:ss`
  (seconds may have a fraction), `h AM` / `h PM` in any case; hours 0–23, or 1–12 with AM / PM;
  minutes and seconds 0–59 — leaving out a date before it. `dateValueOf` reads the date as a cell's
  text is read (`dateSerialFromText`), leaving out a time after it.
- `functions/date-text.ts`: the handlers. The argument must be text, as in Excel; a number is
  #VALUE!. A date literal is turned into its serial before a function sees it, so a literal
  argument is read as written (`literalText`).

Not verified against Excel: whether TIMEVALUE takes an hour past 23 (`"24:00"`, `"25:00"`); here
it is #VALUE!.

Verification: `tests/engine/test_dateTimeValue.ts`.
