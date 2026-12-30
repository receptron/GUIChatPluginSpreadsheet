# fix: write descriptions holding deeply nested data (part of #1832)

## Problem

`stringifyKeepingSignedZero` (`src/core/dataDescription/writeIf.ts`) runs `JSON.stringify` a second time with a replacer, to carry -0 through. A replacer is called from script for every value and overflows the stack at a nesting depth `JSON.parse` reads and a plain `JSON.stringify` writes. So a readable description holding deeply nested data (an unknown property inside `table@1`, say) could not be written by any edit: `confirm`, `accept` and `updateDescription` threw `RangeError` before writing. No wrong write resulted. Reproduced through `confirm` on a fresh description.

## Change

- The replacer pass still runs first, so every value it can take is written exactly as before.
- Only when it throws `RangeError` is the plain output used, and only if `surelyFreeOfNegativeZero` (`src/core/dataDescription/negativeZero.ts`, pure) says the value surely holds no -0 that `JSON.stringify` writes. Otherwise the original error is thrown, as before.
- The walk uses an explicit stack, not recursion. It reads arrays by index only, as `JSON.stringify` writes them, and visits each object once, because a description is a `structuredClone`, which keeps an array's other properties and shared or cyclic references. It answers "cannot tell" for an object with `toJSON`, whose output it does not see. If the walk itself fails (a `Set` past its capacity), that also counts as "cannot tell".

The review found the walk's gaps one shape at a time: extra array properties, a `Set` over capacity, `toJSON`. So the walk was moved behind the replacer, where any gap can only refuse a value that was refused before.

## Verification

- `tests/core/test_negativeZero.ts`, generated and seeded (`NEGATIVE_ZERO_SEED` to replay): the walk is never "surely free" where `JSON.stringify`'s own replacer meets -0, and is wherever it does not and nothing has `toJSON`. The generator includes arrays pointing back at themselves, shared values and `toJSON` objects.
- `tests/core/test_dataDescriptionWrite.ts`: an edit to a description with data too deep for the replacer is written. Such data holding -0, a `Date` or another `toJSON` object is refused with `RangeError`. -0 returned by `toJSON` is kept.
- Each test was checked by putting its defect into the code: plain output on any overflow, never plain, `toJSON` ignored, no visited set, arrays walked by their values. Running the walk before the replacer is an equivalent change (same output), so no test can tell it apart.
