# fix: write descriptions holding deeply nested data (part of #1832)

## Problem

`stringifyKeepingSignedZero` (`src/core/dataDescription/writeIf.ts`) always runs `JSON.stringify` a second time with a replacer, to carry -0 through. A replacer is called from script for every value, and it overflows the stack at a nesting depth `JSON.parse` reads and a plain `JSON.stringify` writes without trouble. So a readable description holding deeply nested data (an unknown property inside `table@1`, say) could not be written by any edit: `confirm`, `accept` and `updateDescription` threw `RangeError` before writing. No wrong write resulted. Reproduced through `confirm` on a fresh description.

## Change

- `holdsNegativeZero` (`src/core/dataDescription/negativeZero.ts`, pure): whether a value holds -0 where `JSON.stringify` writes it, found with an explicit stack, not recursion. Arrays are walked by index only, as `JSON.stringify` writes them, and each object once: a description is a `structuredClone`, which keeps an array's other properties and shared or cyclic references, and following those could repeat or never end.
- The serialiser returns the plain `JSON.stringify` output when the value holds no -0, and runs the replacer only when it does.

A value both deeper than the replacer can go and holding -0 still throws `RangeError`, as before; nothing is written.

## Verification

- The old and new serialiser were run side by side on generated JSON values, many holding -0: the output was identical for every one.
- Kept from that run: the generator (with arrays carrying a property pointing back at themselves, and shared halves), and the property that `holdsNegativeZero` agrees with what `JSON.stringify`'s own replacer meets (`tests/core/test_negativeZero.ts`, seeded, `NEGATIVE_ZERO_SEED` to replay).
- `tests/core/test_dataDescriptionWrite.ts`: an edit to a description holding data nested deeper than the replacer can go is written, the data kept.
- Each test was checked by putting its defect into the code: the fix removed, the replacer never run (signed zero lost), only the first child walked.
