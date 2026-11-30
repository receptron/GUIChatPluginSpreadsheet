# fix: text and logical values in number arguments (#298)

`numberArgument` (registry.ts), the shared reader of the math functions' arguments and of the
numeric arguments of VLOOKUP, HLOOKUP, MATCH, XLOOKUP, XMATCH and IRR's guess, read through the
lenient `toNumber`: text that is no number and TRUE / FALSE were 0. `=ROUND("a",1)` was 0 and
`=POWER(2,"a")` was 1.

Change: `numberOrError` reads through `toScalarNumber` (numericCoercion.ts), Excel's scalar
reading. Text that is no number is #VALUE!, a logical value is 1 or 0, and numeric text is its
number. `numberArgument` reads a blank cell and an argument written empty as 0 before that.

Out of scope: readers that are not `numberArgument` (REPLACE's num_chars; the logical arguments of
TEXTJOIN, UNIQUE, TOROW; DAYS360's method) and range reads (#259).

Verification: a differential of the math functions against main over generated arguments
(numbers, numeric text, other text, "", TRUE / FALSE, references to each, blank cells, empty
arguments). No call over numbers alone changed; every change has text or a logical value in it.
Tests: `tests/engine/test_textInNumberArguments.ts`, `tests/engine/test_numberErrors.ts`.
