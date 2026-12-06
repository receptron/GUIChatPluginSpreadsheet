# 15-digit rounding: exact ties and the scientific exponent (#778)

Part of #680, census row 12.

## Problem

1. A double lying exactly halfway at the 15th significant digit (`100000000000001.5`) is rounded up by `toPrecision`/`toExponential`; Excel keeps the lower 15 digits. This reaches ROUND and its family (through `atExcelPrecision`), `&`/VALUETOTEXT (`generalNumberText`) and FIXED/TEXT digits (`numberText.decimalParts`).
2. TEXT's exponent form picks its exponent with `floor(log10(x))`, which is one too high for all-nines values, so the mantissa is `0.999…` and is written as `1.000…` (or `0.999…`, with enough decimals).

## Approach

- New pure module `src/engine/fifteenDigits.ts`: the 15 significant digits of a double, rounded to nearest, an exact tie toward zero. A tie is found with a cheap 16-digit candidate test and confirmed on the double's exact decimal expansion (BigInt), so values merely near a tie keep the correct rounding.
- `atExcelPrecision`, `generalNumberText` and `numberText.decimalParts` take their 15 digits from it.
- `numberLayout` exponent form: reduce the value to its 15 digits first and take the exponent from those digits instead of `log10`.

Left out (separate rules, noted on #778): number literals past 15 digits, FIXED/DOLLAR past 255 characters.

## Verification

- Census old vs new over the goldens touched: the row's tie and all-nines cases newly match, none stop matching.
- Old vs new over generated doubles at and near ties at every scale, through ROUND/ROUNDUP/ROUNDDOWN, `&`, FIXED and TEXT: every changed answer is an exact tie (or an all-nines exponent), and none elsewhere.
- Permanent test: generator of exact ties and near ties with the property "an exact tie keeps the lower digits, any other value matches correct rounding".
