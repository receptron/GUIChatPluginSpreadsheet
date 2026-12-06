# Reading text as a number, a date or a time as Excel does (#685, row 1 of #680)

## Problem

VALUE, DATEVALUE, TIMEVALUE, NUMBERVALUE and text in arithmetic read text differently from Excel's
recorded answers (formulon, Mac Excel 365 en-US; the ja-JP Mac and Windows sets for Japanese text).

## Sub-rules fixed (each pinned by recorded answers)

1. **Number range and digits** (`decimalText.ts`, pure). The decimal exponent of the first significant
   digit must lie in -309…307, a trailing percent folding two places into it first (`1e309%` is
   1e307); a value below the smallest normal double reads as 0; digits past the 15th are dropped;
   text longer than 255 characters is no value. Used by `parseNumericString` (VALUE, arithmetic,
   criteria, typed cells, TEXT's reading of text) and by NUMBERVALUE, where a trailing percent divides
   after the range is checked (`NUMBERVALUE("1e309%")` is `#VALUE!` in Excel).
2. **AM/PM** (`timeText.ts`). Hour 0–12 with a marker (`0 PM` is noon), a single `A`/`P`, a space
   before the marker required (`1:30PM` is `#VALUE!`), a dot after it allowed, full-width `ＰＭ`.
3. **Times and year-less dates where a number is needed.** `numberFromText`, which arithmetic,
   `toScalarNumber` and criteria use, now reads what VALUE reads: a time, a date and time, or a date
   (`="01:00"*24` is 1). A trailing space is allowed, a leading one is not (`"1/2 "+0` vs `" 1/2"+0`).
4. **Year-less pairs** (`yearlessDate.ts`, pure). `1/13`, `1 / 2`, `Jan 2`, `Jan1`, `Jan-1`,
   `Sept 2`, `2 Jan`, `26-Jan` fall in the current year; after a month name a number no day can be is
   the year (`Jan 32` is 1932-01-01, `Jan 2026` 2026-01-01). A month by number takes no year fallback:
   en-US reads `2/30` as 1930-02-01, ja-JP refuses it.
5. **Japanese text** (`japaneseDateText.ts`, pure; `halfWidthAscii` in `widthText.ts`). Era dates
   (`令和6年4月1日`), `2024年1月1日` in VALUE, `1月2日`, `8時30分(15秒)`, and full-width letters,
   digits and signs in VALUE / DATEVALUE / TIMEVALUE / arithmetic. A kanji date takes no time after it.

`generalNumberText` writes a value below the smallest normal number as `0` / `-0`, as Excel's `&`,
CONCATENATE, TEXTJOIN and COMPLEX do (`subnormal_text_render`: `COMPLEX(1,0-EXP(-720))` is `1-0i`):
without it `VALUE(EXP(-720)&"")`, which matched before only because the reader accepted the
subnormal text, would stop matching. The complex-function tests that expected mpmath's subnormal
parts now expect Excel's `0`, and `COMPLEX(1E-308,1E-308)` writes `0+0i`, so dividing by it is `#NUM!`.
A typed `1E308` is text, as in Excel (the largest typed number is 9.99999999999999E+307), so the
AVERAGEIF overflow test types `9E307`.

## Locale choice

Where en-US and ja-JP Excel disagree on Japanese text (era dates, kanji, full-width digits, an
ideographic space between date and time), the engine follows ja-JP, as it already did for
`2024年3月15日` and does for the byte functions. Those en-US cases flip from matching to not; the PR
lists them. Everywhere else no recorded case that matched before stops matching. A cell holding
full-width digits stays text (only a formula's reading folds them), so lookups of `"１２３"` keep their
answers.

## Left out

Typed cells keep their date reading (`parseDate` in `sheetPreparation.ts`): a typed year-less date
would move with the calendar year, and a typed time would need a display format. Time fields that
overflow (`25:00`, `1:99`, `9999:59`), fractions of a second rounded to milliseconds, mixed fractions
(`1 1/2`), currencies other than `$`, leading percents (`%5`), NUMBERVALUE's separator rules, triples
(`13/2/2026`, `1/2/3`, `Jan 1, 29`), a time before the date (`1:30 1/2`), DATEVALUE of a time alone.

## Verification

- `tests/engine/test_textValueReading.ts`: the pure readers both ways.
- `tests/engine/test_textValueReadingExcel.ts` over `tests/engine/fixtures/text-value-reading-excel.json`:
  every recorded case this change makes match.
- The #680 census harness, old against new over every recorded case of the three sets; generated
  formulas and generated texts old against new, every changed answer explained.
- Typed cells checked in the browser (`yarn dev`).
