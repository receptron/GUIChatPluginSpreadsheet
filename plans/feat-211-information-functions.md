# feat: information functions (#211)

ISNUMBER, ISTEXT, ISNONTEXT, ISLOGICAL, ISBLANK, ISERROR, ISERR, ISNA, ISEVEN, ISODD, NA, N, T,
TYPE and ERROR.TYPE were missing (#NAME?). They are the checks a model reaches for around
lookups and imported data (`IF(ISNUMBER(A2),…)`, `ISNA(MATCH(…))`).

- `information-math.ts` (pure): each answer from an `InspectedValue` — a value, a blank cell, or
  a table. A blank cell is its own kind because reading it gives 0, yet ISNUMBER says FALSE.
- `information.ts`: reads the one argument through `isBlankReference` first, then evaluates it
  with any thrown failure turned into its error value (as IFERROR catches), so an error is
  looked at, not propagated. A one-cell table is its cell; a larger one is TYPE 64.
- New README category `### Information`.

Out of scope: an IS function over a range (`ISNUMBER(A1:A9)`) is one answer for the table, not one
per cell as Excel 365 spills; ERROR.TYPE of this engine's own `#ERROR!` is #N/A.

Verification: tests/engine/test_informationFunctions.ts; test_documentedFunctions.ts checks the README.
