# feat: EPOCHTODATE and the TO_ conversion functions (#615)

## Problem

Google Sheets' EPOCHTODATE, TO_DATE, TO_DOLLARS, TO_PERCENT, TO_PURE_NUMBER and TO_TEXT are
`#NAME?`. Four of them change only how a number shows; Google says each is "equivalent to"
a Format > Number choice. The engine has one way for a formula to choose its display: a yes or no
on showing a date (dateDisplay.ts).

## Approach

- `impliedFormat.ts` (pure):
  - `impliedFormatOf(body)` is the format a formula carries from its leading call:
    - TO_DOLLARS: `$#,##0.00`, Google's Currency;
    - TO_PERCENT: `0.00%`, Google's Percent;
    - TO_DATE: the sheet's date format;
    - EPOCHTODATE: `M/D/YYYY H:MM:SS`, as Google's page shows it.
  - `shownFormatOf` also gives the date for a leading date function, for TO_TEXT.
- The display pass (calculator.ts) hands that format to `formatCellForDisplay`, through a new
  optional last parameter. It applies after a cell's own format and before the date guess, so an
  explicit format still wins. Spilled cells get it from their anchor's formula.
- dateDisplay.ts: a formula that starts with TO_PURE_NUMBER never shows a date. The leading-date
  check moved into `startsWithDateFunction`, which `shownFormatOf` reuses.
- `conversion.ts` (handlers):
  - A number answers itself, or for TO_TEXT its text as shown. Anything else answers unchanged, as Google documents.
  - TO_TEXT's format comes from, in order: the referenced cell's own format, the format its formula carries, the argument's own leading call, or General. A cell a table spilled into on the same sheet takes its anchor's format, or the format the anchor's formula carries, as the display pass shows it; the context's `spillAnchorOf` gives that. A spilled cell on another sheet is not resolved.
- `conversion-math.ts`: `epochSerial`. The milliseconds are divided by a day, plus the serial
  of 1970-01-01. Fractional milliseconds are dropped after rounding to a double's digits, so
  1.001 s is 1001 ms. A negative timestamp, or a unit other than 1, 2 or 3, is `#NUM!`. The unit is a code, as WEEKDAY's return type is, so 1.5 is not truncated.
- All six names are in the elementwise set.

## Verification

- Every example on EPOCHTODATE's page shows as the page shows it.
- A differential run of the display pass: generated formulas over date-formatted, percent and
  date-formula cells were calculated on main's src and on this branch. The test calls the date
  functions, YEAR, N, VALUE, TEXT and NOW. No displayed value differed, and some showed as dates.
- Unit tests for the pure parts, in both directions.
