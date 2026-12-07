# Date text with a numeric month reads as Mac ja-JP Excel does (#829)

Part of #685 and #680 (decision 15).

## Rule (Mac ja-JP recordings)

Text of digits joined by `/` or `-`, the month written as a number:

- three numbers, the last of four digits (`1/2/2026`, `3-2-2023`): no date;
- three numbers of one or two digits: year/month/day, the year in its century (`1/2/3` is
  2001-02-03, `29/1/1` 2029-01-01, `30/1/1` 1930-01-01); no other order is tried (`3/15/29` and
  `1/13/26` are no date);
- two numbers joined by `/`, the first of one or two digits: month/day of the current year, else
  day/month of the current year (`13/1`), else year/month on the first day (`31/4` is 1931-04-01);
  a second number of three or four digits is no date (`1/2026`);
- four digits then `/` and a month (`2026/1`): that month's first day.

A year-first date with four digits (`2026/1/2`) is read as before.

## Where

A pure rule file `src/engine/numericDateText.ts` answers: not this form / a serial / no date.
The text readers (VALUE, DATEVALUE, TIMEVALUE, arithmetic, criteria, date-function arguments,
TEXT's value reading) ask it first in the month-first reading. The day-first preference and the
typed-cell reader (`parseDate`, `sheetPreparation`) keep their reading: no recording shows how
ja-JP reads a typed `1/2/2026`.

## Proof

- Census old vs new over the goldens with date text: ja-JP cases newly matching, en-US cases that
  stop matching listed in the PR.
- Old-vs-new differential over generated date texts (both orders, two- and four-digit years, `/`
  and `-`, spaces) through VALUE, DATEVALUE, `"…"+0`, criteria, a date-function argument and a
  typed cell; every changed answer explained. Generator and property kept as a test.
