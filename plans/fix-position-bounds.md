# fix: a position before the first is #VALUE!; REPLACE's positions (#372)

## Problem

- VLOOKUP / HLOOKUP with an index below 1 and INDEX with a negative position answered `#REF!`; Excel answers `#VALUE!` (Microsoft's VLOOKUP and HLOOKUP pages). Past the table stays `#REF!`.
- REPLACE took a start of 0 or below and a negative count, and added the two positions before truncating them.

## Fix

- `positionOutsideError` (formulaRefs.ts, pure): `#VALUE!` before the first position a function takes (1 for a lookup index, 0 for INDEX, whose 0 is the whole line), `#REF!` past the end. VLOOKUP, HLOOKUP and INDEX answer it when the position is outside.
- REPLACE (functions/text.ts): `#VALUE!` for a start below 1 or a negative count; each position truncated on its own.
- `test_lookupBounds.ts` pinned `#REF!` for a zero or negative lookup index; it now pins `#VALUE!`, with the reason.

## Tests

`tests/engine/test_positionBounds.ts`: the pure rule both ways, each function's edges, and REPLACE's ordinary uses unchanged.
