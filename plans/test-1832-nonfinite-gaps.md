# Test gaps left from the review of the non-finite refusal (part of #1832)

## Why

The review of #1871 left three gaps, listed on #1832:

- the stored-overflow test matched the message only, not that the refusal is a `RangeError`;
- the refusal was tested through `updateDescription` and `importData`, not `confirm` or `accept`;
- nothing pinned that a boxed finite number is still written as its value.

## Changes (tests only)

- `tests/core/dataDescriptions.ts`: `importedWithOverflow()` (the sales description with an unknown property holding
  `1e400`, and a token for it) and `refusedAsNonFinite(pattern)` (a `RangeError` whose message matches).
- `test_dataDescriptionWrite.ts`: the stored-overflow test checks the class; a boxed finite number in an edit is
  stored as its value.
- `test_dataDescriptionConfirm.ts`: a confirmation and a correction on such a description are refused, writing nothing.
- `test_dataDescriptionAccept.ts`: an accept on such a description is refused, writing nothing.

## Verification

Each mutation of `writeIf.ts` must fail a new test: the refusal thrown as `Error`; every boxed number refused;
the refusal removed.
