# Cell display: number codes read the way TEXT reads them

Issue #1166 (part of #680).

## Problem

The cell display (`formatNumber`, also behind `TO_TEXT`) sends a plain one-section code to `ownReading`, a hand-written reader. It takes the decimal count from a `.0+` run only. With no point, `%` falls back to two decimals and a plain code to JavaScript's digits, so `0%` shows `50.00%` and `0` shows `1.1098`. `#`, `?`, exponent and scaling commas are not read either. `TEXT` reads the same codes through `textFormat.ts` / `numberLayout.ts` and already writes what Excel writes.

## Approach

- `formatter.ts`: a code that is not a date goes to `formatWithPattern`, TEXT's reader, so the display and TEXT write a number code the same way, as in Excel. Dates keep their reader. A code TEXT's reader declines (a non-finite value, more decimals than Excel writes) is shown as General text, as before for an unreadable code.
- Delete the hand-written `$` / `%` / `,` / `.0+` branches; nothing else uses them.
- `numberLayout.ts`: name the decimal-places rule (`decimalPlaces`) so it can be tested directly.
- Update the comments in `formatter.ts` and `textFormat.ts` that describe the old split.

## Verification

- Display census: every `TEXT(number, "code")` case in the recorded Excel goldens, read through `formatNumber` before and after; report cases newly matching and any lost.
- The formula census over the TEXT goldens, before and after (TEXT's path is unchanged).
- Old against new over generated values and codes; every changed answer explained by the rule.
- Permanent test: for generated values and non-date codes, the display equals TEXT; plus fixed cases for rounding half away from zero, negatives, 0, very large and very small values, and empty sections.
- The demo in a browser: the `0%` column of the sample sheet.
