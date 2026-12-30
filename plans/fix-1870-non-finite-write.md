# fix: refuse writing a number JSON cannot hold (#1870)

## Problem

A stored description holding a number JSON cannot write (`1e400`, read by `JSON.parse` as `Infinity`) reads as fresh, and any edit then writes it as `null`: the edit succeeds and changes a value it did not touch. The same goes for NaN or an infinity given in an edit or an import draft.

## Decision

Refuse at write time (the user's choice on #1870). Reading is unchanged.

## Change

`serializeDescription` (`src/core/dataDescription/writeIf.ts`) already runs `JSON.stringify` with a replacer, which sees every value exactly as `JSON.stringify` writes it (after `toJSON`). The replacer now throws `RangeError` ("… holds Infinity at "big", which JSON would write as null") for NaN and ±Infinity, boxed numbers included. Every writer (`importData`, `updateDescription`, `confirm`, `accept`) goes through it, so nothing is written. This is the same kind of refusal as the existing size limit.

## Verification

- `tests/core/test_dataDescriptionWrite.ts`: stored `1e400`, `-1e400` and `1e400` in an array refuse an edit and leave the stored text unchanged; NaN, Infinity and a boxed -Infinity in an edit, and Infinity in an import draft, are refused with nothing written.
- Mutation checks: the refusal removed, boxed numbers not unboxed, NaN let through; each fails a test.
