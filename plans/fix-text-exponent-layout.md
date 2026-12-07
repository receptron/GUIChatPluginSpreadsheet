# TEXT: exponent mantissas, 128 decimals, General below 1E-04, trailing `!` (#866, part of #680)

## Problem

Row 4 of #680 ("TEXT format codes, other") leaves four groups the engine misses on Mac en-US, Mac ja-JP and Win ja-JP:

1. An exponent code with several integer placeholders that does not start with `#` (`00.0E+00`, `000.0E+00`, `0,0E+00`) is declined and TEXT writes the bare number. Zero writes `0.0E+0` under `##0.0E+0` where Excel writes `000.0E+0`.
2. More than 127 decimals writes the bare number where Excel answers `#VALUE!`.
3. General (and so `@` on a number) writes `0.00001` for 1.0000001E-05 where Excel writes `1E-05`.
4. `TEXT("hello","0;0;0;@!")` is `#VALUE!` in ja-JP.

## Approach

1. `numberLayout.ts`: any number of integer placeholders reads in exponent form. The exponent is a multiple of the mantissa's width: the integer placeholder count, at least four when the mantissa groups thousands (`0,0E+00` gives `-1,235E+00`; the four-digit floor is read off that one recording and matches formulon). A zero mantissa writes 0 in every integer placeholder, `#` included, as a number with no digits already does, with exponent 0. The `anyMantissa` reading in `textFormat.ts` that existed only to let digitless numbers through goes away.
2. `formatCodeRefusal.ts`: a number section with more than 127 decimal placeholders refuses the whole code, as the other value-independent refusals do.
3. `generalDisplayText.ts`: below 1E-04 the decimal form is taken only when it is exact at 15 digits; otherwise the scientific form. At and above 1E-04 the nearer form still wins and a tie still goes to the decimal form (`0.0001000001` stays `0.0001`). This moves the cell General display too.
4. `formatCodeRefusal.ts`: a section ending in an unquoted, unescaped `!` (ja-JP's escape with nothing after it) refuses the code. Locale split: Mac en-US writes `hello!`; the rule follows Mac ja-JP.

Group 5 (full-width code characters) is left.

## Verification

- census2 over every Mac en-US, Mac ja-JP, Win ja-JP and IronCalc golden holding TEXT/CELL/DOLLAR/FIXED, old against new.
- Old against new over generated exponent codes × values (every exponent, both signs, 0), every changed answer explained; the generator and its property kept as a test.
- Old against new for General over generated magnitudes around 1E-04.
- Browser check of a General cell holding 1.0000001E-05 on the demo.
