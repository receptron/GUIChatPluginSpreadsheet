# Lookups: number vs number-like text, and MATCH's match type over an array lookup value

Part of #680; issue #741.

## Rules (from Excel's recorded answers)

1. An exact-match lookup (MATCH 0, VLOOKUP/HLOOKUP FALSE, XMATCH/XLOOKUP match mode 0 and -1/1 on a tie) never pairs a number with a text, even text that reads as that number (`"5"`, `" 10 "`, `""` against 0).
   - formulon `lookup.golden.json` `vlookup_blank_value_skips_text_zero_key`; IronCalc `calc_tests__LOOKUP_AND_REFERENCE__MATCH` C33, C37.
2. MATCH with an array lookup value reads a match type other than -1, 0 and 1 by its sign: positive as 1, negative as -1. A scalar lookup value keeps #N/A for such a type.
   - formulon `lookup.golden.json` `match_array_invalid_match_type_precedence`.

## Change

- `isSameLookupValue` (`functions/lookup-math.ts`): strict equality where loose `==` was used.
- `exactMatchIndex.ts`: a number is found among numbers only, a text among texts only (the loose numeric-text maps go). The index keeps answering what the scan answers; `test_exactMatchIndex.ts`'s generated property checks that.
- MATCH (`functions/lookup.ts`): the array-lookup path coerces the match type by sign, through a small pure rule with its own tests.

## Out of scope (listed, not changed)

- Argument-shape errors in VLOOKUP/HLOOKUP/MATCH (`error_args_lookup_shape`), XLOOKUP returning a reference to a blank, ja-JP collation of `ー`/`ゝ`, full-width digits, MATCH over a scalar lookup array (`match_scalar_lookup_array`).
- Criteria (COUNTIF family) keep their number/text reading: Excel's `COUNTIF(A1,5)` counts a text `"5"`.

## Verification

- Census old vs new over formulon en-US/ja-JP and IronCalc goldens: newly matching cases pinned in `tests/engine/fixtures/lookup-number-text-excel.json`; no case that matched stops matching.
- Old vs new over generated lookup workbooks; every changed answer pairs a number with a text, or is MATCH over an array lookup value with a match type outside -1/0/1.
