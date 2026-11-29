# fix: text that is no logical value is #VALUE! in IF / NOT / AND / OR / XOR (#229)

`coerceToBoolean` reads any non-empty text as true, so `=AND("hello")` and `=IF("hello",1,2)`
answered TRUE and 1 where Excel answers #VALUE!.

- `logicalOf` (logicalValues.ts): a value as a logical value, its error, or #VALUE! for text
  that is not empty, TRUE / FALSE (any case) or a number. AND / OR / XOR / NOT and IF's
  condition read through it; the first error, in argument order, is the answer.
- AND / OR / XOR read a single-cell reference as they read a range (`isSoleReference`): its text
  and blank are skipped, as Excel skips them in a reference. `AND(A1)` with text in A1 was TRUE;
  it is now #VALUE!, nothing being left to read.

Left as it was: empty text and numeric text read as before (FALSE, and their number), since
whether Excel's IF takes `"1"` or `""` is not verified here and a blank cell reaches IF as empty
text; the other functions that read a logical argument through `coerceToBoolean` (statistics
flags, regression `const`) are not changed; an IF whose branch is a reference answers the cell's
value, so `AND(TRUE,IF(TRUE,A1,1))` reads A1's text directly where Excel would skip it.

Verification: `tests/engine/test_logicalText.ts`, and `test_logicalTextGenerated.ts`, which checks
generated nested IF / NOT / AND / OR / XOR formulas over a sheet of text, numbers, logical values,
a blank and an error against a reference written from the rules above (fails on main).
