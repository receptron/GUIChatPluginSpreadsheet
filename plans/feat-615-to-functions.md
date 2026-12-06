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
  - TO_TEXT of a reference is the text that cell shows. The context's `shownFormatAt(ref, value)` asks the display pass's own rule, `displayFormatOf` in cellFormatting.ts: the cell's format, the format its formula's leading call carries, then a date by origin within the date-serial window. A cell a table spilled into on the same sheet takes its anchor's formula, and its anchor's format where it has none. `formatCellForDisplay` decides through `displayFormatOf` too, so the two cannot drift; its signature is as on main. Any other argument is written in the format its own leading call carries, or General.
- `conversion-math.ts`: `epochSerial`. The milliseconds are divided by a day, plus the serial
  of 1970-01-01. The timestamp becomes milliseconds by moving the decimal point of its shortest
  decimal form (`shiftedWholePart`), and the fraction left is dropped. Multiplying would make 1.001 s
  1000.9999… ms, and rounding to a double's digits first would round a real fraction up, as
  123456789012345.6 ms to …346. A negative timestamp, or a unit other than 1, 2 or 3, is `#NUM!`. The unit is a code, as WEEKDAY's return type is, so 1.5 is not truncated.
- All six names are in the elementwise set.

## Verification

- Every example on EPOCHTODATE's page shows as the page shows it.
- A differential run of the display pass: generated formulas over date-formatted, percent and
  date-formula cells were calculated on main's src and on this branch. The test calls the date
  functions, YEAR, N, VALUE, TEXT and NOW. No displayed value differed, and some showed as dates.
- Unit tests for the pure parts, in both directions.
- A generated test checks that TO_TEXT of a cell is the text that cell shows (seed env `TO_TEXT_SEED`).
- `formatCellForDisplay` was restructured around `displayFormatOf`. The old version was run beside the new one over generated cells, values, flags and formulas, and their results did not differ.
