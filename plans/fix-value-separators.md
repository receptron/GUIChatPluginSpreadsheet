# fix: VALUE reads separators and currency as a cell does (#315)

`parseValueText` (functions/text.ts) stripped every `$` and `,` before reading, so `VALUE("1,2,3")`
was 123 and `VALUE("1$234.50")` 1234.5. It now reads through `parseNumericString`, the rule a cell
and arithmetic already use: commas only between groups of three digits, one `$` at the start (a
sign before or after it), a `%` at the end. The accounting brackets from #313 stay, with a `$`
inside or before them.

Verification: a differential of VALUE old against new over generated numeric text; every change is
to `#VALUE!`, on text holding a `$` or `,` out of place. Tests: `tests/engine/test_valueSeparators.ts`.
