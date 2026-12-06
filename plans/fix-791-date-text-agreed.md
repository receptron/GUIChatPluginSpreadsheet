# Text Excel reads alike in en-US and ja-JP: mixed fractions, time before date, written dates

Part of #680 (row 1 of the census refresh). Part of #685. Issue #791.

## Rules (from Excel's recorded answers, Mac en-US, Mac ja-JP and Windows ja-JP agreeing)

- A mixed fraction is a whole number (plain or in comma groups), spaces, then `numerator/denominator`, each of up to five digits and at most 32767, the denominator not zero. A sign before the whole number applies to the sum. VALUE, arithmetic and criteria read it; with a percent it is no number. A yen or dollar amount may be one (`¥1 1/2`).
- A time may come before a date (`1:30 1/2`, `6 PM 2026/7/7`). A date after a date and time is read and left out (`2026/1/1 1:30 1/2`). Only spaces stand between date and time (a tab is no value).
- VALUE reads a month-name date with its year as `Mmm d, yy(yy)` (the day may touch the name, spaces may stand before the comma, at least one after it) or `d Mmm yyyy` / `d-Mmm-yy` with spaces or hyphens; `Jan 1 2026` (no comma) is no value.
- A slash date with a three- or four-digit year: in the month-first reading a first number past 12 is no date (no day-first fallback), and the year is the year written (`0026` is no year Excel has). Two-digit years are left alone (the readings disagree there). A month-name date's year is two or four digits.
- DATEVALUE allows spaces around the separators of a year-first date (`2026 - 01 - 01`).
- ja-JP: era letters (`R6.4.1`, `H31/4/30`; M, T, S, H, R) read as the era date, with no time after them; a year, month and day in kanji may have leading zeros.

## Design

- `src/engine/mixedFraction.ts` (pure): `mixedFractionValue(text, readWhole)`. `numericCoercion.formulaNumberText` reads it where a whole number is read without percents.
- `src/engine/monthNameDate.ts` (pure): VALUE's month-name dates with a year. `src/engine/slashDateRefusal.ts` (pure): the month-first and written-year refusals for VALUE's slash dates.
- `src/engine/timeText.ts`: a time before a date, a trailing date after date and time; DATEVALUE's numeric dates lose the day-first fallback in the month-first reading and take spaces around separators.
- `src/engine/clockText.ts`: only a space stands before a time.
- `src/engine/japaneseDateText.ts`: era letters, leading zeros.
- Typed cell input (`parseDate`, `parseNumericString`) is not touched.

## Left for later

Cases where en-US and ja-JP disagree, among them dash-joined month-day-year (`10-12-1999`, `3-2-2023`: en-US reads them, ja-JP refuses) and two-digit-year forms; `1:30.5:00`; `1:30-5-5`; VALUE of a year-first date with spaced separators or past 2100.

## Verification

- Census old against new over the text-reading goldens; generated old-against-new differential over VALUE, `"…"+0`, DATEVALUE, TIMEVALUE, COUNTIF criteria; typed cells in the demo browser.
- Tests for each pure rule in both directions, recorded cases added to `tests/engine/fixtures/text-value-reading-excel.json`.
