# AREAS (#363)

## Problem

`AREAS` is `#NAME?`. The union operator (`(A1:A2,B1)`) is not parsed as a value either: `SUM((A1:A2,B1))` is 0.

## Scope

AREAS only. It needs a reference's shape, not its value, so it reads its argument's text:

- `referenceAreas.ts` `areaCount(text)` (pure): 1 for a cell or a range (a sheet prefix, anchors and whole columns included); for a union in brackets, the sum of its pieces' counts, nested unions included; null for anything else.
- Handler (`functions/reference-calls.ts`): an OFFSET or INDIRECT argument left unresolved (inside IF) is resolved to the reference it names first. Something that is no reference answers the error it evaluates to, or `#VALUE!`.

The union as a value (SUM, INDEX's area number, ROWS answering `#REF!`) is left open on #363.

## Tests

`tests/engine/test_areas.ts`: the pure counter in both directions, Microsoft's examples, reference calls, errors, and a generated check that a union of n generated references counts n.
