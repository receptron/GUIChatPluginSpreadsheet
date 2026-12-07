# WEEKDAY reads its serial to the second (#1033)

Part of #680 (census3 rerun at 0f44b45f, ranked by the agent after the f3ca663e list ran out).

## Problem

`=WEEKDAY(40000.9999999)` is 3 in Excel (Mac en-US, Mac ja-JP and Win ja-JP agree). The engine floors the serial
and answers 2. DAY, MONTH, YEAR and the clock functions already read a serial rounded to the second
(`daySerialToTheSecond`), as Excel's recorded `DAY(40000.9999999)` 7 shows.

## Rule

- WEEKDAY's day is the serial rounded to the second, then floored (formulon `round_date_arg_to_second`).
- A serial that rounds past 9999-12-31 is `#NUM!`, as formulon decides and as DAY already does.
- Unchanged: WEEKNUM and ISOWEEKNUM floor (formulon floors them; nothing recorded), and the rest of
  date-calendar.ts.

## Approach

`weekdayOf` in `src/engine/date-calendar.ts` (already pure) reads `daySerialToTheSecond(serial)`.

## Verification

- census old vs new over every golden on the four targets: the three WEEKDAY cases newly match, none lost.
- Old/new differential over generated serials (whole days, offsets near midnight on either side of the
  half-second rounding point, the last day, negatives, return types): every changed answer is the weekday of
  the serial rounded to the second.
- Tests in `tests/engine/test_weekdaySecond.ts`: the rule both ways, the recorded case, the last-day edge, and a
  generated property with a printed seed (`WEEKDAY_SECOND_SEED`).
