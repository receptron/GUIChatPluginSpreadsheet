# USDOLLAR and ECMA.CEILING (#560, part of #548)

Excel keeps both names for compatibility: USDOLLAR is DOLLAR, ECMA.CEILING is CEILING.

- `src/engine/functions/aliases.ts`: both copied under their new names.
- `src/engine/registry.ts`: both added to `ELEMENTWISE_FUNCTIONS` next to DOLLAR and CEILING, because that list goes by name (`=INDEX(USDOLLAR({1234.5,1234.5},2),2)`, `=ECMA.CEILING(K1:K3,2)`).
- `src/engine/numberText.ts` `dollarText`: with negative decimals the number is rounded before it is formatted, so the rounded number's sign picks the parentheses (`=USDOLLAR(-4,-1)` is `$0`). With zero or more decimals the number's own sign still does (`=DOLLAR(-0.4,0)` is `($0)`). DOLLAR changes too: USDOLLAR is the same function.

## Ground truth

formulon's oracle (Excel 365 for Mac): `usdollar` and `argument_shapes_batch6` recorded under en-US, `ecma_ceiling` and `error_pair_2` under ja-JP. Every recorded answer is cited in `tests/engine/test_usdollarEcmaCeiling.ts`.

## Left out

- YEN and BIG5: formulon's oracle has them only as the Japanese and Traditional Chinese spellings of DOLLAR and DBCS.
- Two DOLLAR answers that were wrong before this change and are still wrong: `=DOLLAR(1.23456,1.9999999)` is `$1.23` in Excel (decimals within rounding of a whole number are taken as that number), and `=DOLLAR(VALUE("1E+250"),0)` is #VALUE! (the text would be too long).
