# feat: NETWORKDAYS.INTL and WORKDAY.INTL (#247)

Both were #NAME?. They count and walk working days over a weekend other than Saturday and Sunday.

- `date-calendar.ts`: `addWorkdays` and `countWorkdays` take the weekend as a set of days off,
  Saturday and Sunday by default. Following Microsoft's pages, a week with no working day
  ("1111111") counts 0 working days and makes the walk #VALUE!, and the walk (WORKDAY and
  WORKDAY.INTL) is #NUM! for a holiday outside Excel's dates. NETWORKDAYS and WORKDAY otherwise
  answer as before.
- `weekendArgument.ts` (pure): `weekendOf` reads the weekend argument — a number (1–7 pairs from
  Saturday-Sunday, 11–17 single days from Sunday; another is #NUM!) or seven 0s and 1s from Monday
  (a malformed one is #VALUE!); a blank is the default.
- `functions/calendar.ts`: the two functions share NETWORKDAYS / WORKDAY's handler, which reads
  a weekend before the holidays when told to. `dateDisplay.ts` shows WORKDAY.INTL's answer as a
  date, as it does WORKDAY's.

Verification: the old and new `addWorkdays` / `countWorkdays` were run side by side with the
default weekend over generated serials (edges, times of day, NaN and infinite counts, holidays):
no difference. `tests/engine/test_workdayIntl.ts` keeps the two properties that outlive that
comparison — the .INTL forms with the default weekend answer as NETWORKDAYS and WORKDAY, and for
any weekend the count equals the working days walked one by one.
