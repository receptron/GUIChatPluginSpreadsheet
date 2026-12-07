# DOLLAR writes the ja-JP yen form (#937)

Part of #680.

## Problem

Mac ja-JP and Win ja-JP Excel write `DOLLAR` in the locale currency: `=DOLLAR(1234.5)` is `¥1,235`, `=DOLLAR(-1234.5)` is `¥-1,235`. The engine writes the en-US form, `$1,234.50` and `($1,234.50)`, so every recorded ja-JP `DOLLAR` case that returns text is unmatched.

## Decision

This is a locale split, and it follows Mac ja-JP (the standing decision on #680). The engine has one locale, so the ja-JP rule applies everywhere, as in earlier splits (#877, #895). The Mac en-US `DOLLAR` text cases stop matching on purpose; the PR lists them.

`USDOLLAR` is not part of the split: ja-JP records it in the dollar form with 2 default decimals, as en-US does. It stops being an alias of `DOLLAR` and keeps today's rule.

## Rule (from the recordings)

- The symbol is U+00A5 YEN SIGN, the character the engine already reads (`VALUE("¥1234")`) and writes (`TEXT(x,"¥#,##0")`).
- `decimals` left out is 0. Given, it is read as before: snapped and truncated, more than 127 is `#VALUE!`, negative rounds left of the point.
- The digits are FIXED's with thousands commas.
- A negative amount is written `¥-` before the digits, no parentheses. Which form is chosen follows the rule `DOLLAR` already has: the sign before rounding for zero or more decimals (`-0.001` to 2 places is `¥-0.00`, a negative subnormal is `¥-0`), the rounded sign for negative decimals.
- A text longer than 255 characters is `#VALUE!`, as before.

Not recorded on ja-JP, taken from the en-US rule `DOLLAR` already follows: the rounded sign with negative decimals (`=DOLLAR(-4,-1)` is `¥0`), the 127-decimal cap, and the 255-character cap counted on the yen text.

`FIXED` and `TEXT` already match on ja-JP and do not change. Win ja-JP shows a backslash in a format as `¥` (`TEXT(10,"\$0")` is `¥$10`); that is a font/code-page rendering of the backslash, not DOLLAR's rule, and stays out of scope.

## Approach

- `src/engine/numberText.ts`: add `yenText(number, decimals)` beside `dollarText`; both share one helper deciding whether the negative form is written.
- `src/engine/functions/number-text.ts`: `DOLLAR` calls `yenText` with 0 default decimals; register `USDOLLAR` there with `dollarText` and 2 default decimals.
- `src/engine/functions/aliases.ts`: drop the `USDOLLAR` alias.
- `src/vue/numericCell.ts`: the table right-aligns cells that look like amounts. `($1,234.50)` did; `¥-1,235` did not, since the rule wanted the sign before the currency. Let the sign also come right after a leading currency, so a column of `DOLLAR` answers still lines up.
- Tests: the recorded ja-JP cases, `yenText`'s sign rule, and a generated old-vs-new property (yen text is the dollar text with the symbol, sign form and default decimals swapped). Update tests that pinned the en-US `DOLLAR` form.

## Verification

- Census old vs new over every golden calling `DOLLAR` (Mac en-US, Mac ja-JP, Win ja-JP, IronCalc): the ja-JP text cases newly match, the en-US text cases stop matching, nothing else changes.
- Old vs new over generated numbers and decimals: every changed `DOLLAR` answer is explained by the symbol, the sign form and the default decimals; `USDOLLAR` answers are unchanged.
