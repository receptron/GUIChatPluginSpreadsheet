# fix: read date-only text past 2100 as a date

Issue: #1121 (part of #685).

## Problem

`parseDate` (`src/engine/date-parser.ts`) refuses a numeric date whose year is after 2100.
Every reader built on it refuses such text: `VALUE`, arithmetic on text, `YEAR`/`MONTH`/`DAY`
and the other date arguments, criteria, and a value typed into a cell. The same text with a
time is read (`VALUE("9999/12/31 18:00")`), as are month-by-name and Japanese dates past 2100,
and Excel's own recording reads `HOUR("9999/12/31 18:00")`.

## Rule

A numeric date written as text is a day of Excel's calendar from 1900 through 9999, the range
`writtenDateParts.ts` already uses for the other written dates.

## Change

- `serialFromParts` validates through `serialOfWrittenDay` from `writtenDateParts.ts` instead of
  its own year window, so the range is defined in one place.
- Tests that pinned the old window now pin the new one, both directions (9999-12-31 read,
  10000 and 1899 refused, 2100-02-29 refused).

## Verification

- Census over the text-reading goldens, old against new: nothing lost but cases that only pass
  because the census types a text cell (listed in the PR).
- Differential, old against new, over generated date text: every changed answer is a year
  2101–9999 date that the old code refused.
- Mutation: restoring the old cap fails the new tests.
