# fix: whole-number arguments are snapped and truncated as Excel reads them (#646)

## Problem

Excel reads many whole-number arguments by snapping a value within 2^-22 of a whole number to it,
then truncating toward zero (formulon `snap_near_integer` then `trunc`). The engine truncated
without the snap (`INDEX({1;2;3},1.9999999)` was 1, Excel 2), refused a fraction outright
(`WEEKDAY(1,1.9999999)` was `#NUM!`), or rounded SMALL's k up (`SMALL({10;20;30},1.9)` was 20,
Excel 10).

## Rule, by parameter kind (formulon census)

| kind | reading | places fixed here |
|---|---|---|
| snapped whole | `snappedWhole` = trunc(snap(x)) | INDEX row/column (value form and reference form, `A1:INDEX(…)`), SEQUENCE and RANDARRAY rows/columns, DATE and TIME parts, WEEKDAY/WEEKNUM return type, database field number |
| truncated | trunc(x) | NETWORKDAYS.INTL / WORKDAY.INTL weekend number |
| k-th place | `kthAscendingPlace` | SMALL (trunc(k)), LARGE (snap k, trunc(n+1-k)); k below 1 before any snap is #NUM! |

`snappedWhole` joins `snappedToWhole` in `src/engine/digitCount.ts`; ROUND's `roundDigits` is now
that same function. Already right and left alone: ROUND's digits (#651), ROUNDUP/ROUNDDOWN/TRUNC
(truncate only), QUARTILE (truncate), INDEX's area number (truncate), YEARFRAC's basis (truncate).

## Out of scope

Other formulon snap sites not in the issue's table: ADDRESS, TEXTBEFORE/TEXTAFTER instance, FIXED
decimals, LEFT/MID/RIGHT counts, FACT, VLOOKUP's column (each needs its own recorded cases). Three
recorded DATE cases still differ for reasons other than the snap: the month range limit
(`DATE(2025,32767,1)`), and serial 1 for 1900-01-01 and WEEKNUM in January 1900 (#661).

## Verification

- `tests/engine/test_wholeNumberArguments.ts`: `snappedWhole` and `kthAscendingPlace` both ways,
  recorded answers for each place, DSUM's field, and a generated property (a near-whole argument
  answers as the whole number `snappedWhole` reads it as).
- `tests/engine/test_analysisMath.ts`: SMALL's fractional k is truncated (was asserted rounded up,
  an assumption contradicted by the recorded `SMALL({10;20;30},1.9)` = 10).
- `tests/engine/test_workdayIntl.ts`: a fractional weekend number is truncated (was asserted #NUM!,
  contradicted by the recorded `NETWORKDAYS.INTL(…,1.9999999)` = 23).
- Differential: old and new engines over generated calls of every changed function with whole,
  near-whole, farther and half-fraction arguments. Every changed answer equals the old engine's
  answer with the argument replaced by its reading (or, for SMALL/LARGE, formulon's k-th rule), and
  so does every unchanged call.
