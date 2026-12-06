# fix: INDIRECT R1C1 relative offsets wrap round the grid (#718)

Part of #680.

## Rule (pinned by IronCalc's `INDIRECT.xlsx`, sheet `WrapAroud`, saved by Mac Excel)

- A relative R1C1 part (`R[k]`, `C[k]`) reaches `current + k`; past the grid (rows 1..1048576, columns A..XFD) it wraps modulo the axis length.
- An offset whose size is the axis length or more (`R[-1048576]`, `C[16384]`) is `#REF!`.
- Absolute parts and parts with no number are unchanged; a range's wrapped corners are normalized as before.
- Whole rows/columns (`R[-4]`) wrap the same way.

## Scope

- Pure rule in `src/engine/r1c1Offset.ts`, used by `r1c1Part` in `referenceArithmetic.ts` (shared by cell, range and whole-row/column R1C1 text, sheet-qualified or not).
- Not touched: OFFSET (`offsetBounds`, Excel answers `#REF!` past the edge) and A1-style INDIRECT.

## Verification

- Census (sparse-grid copy of the harness) old vs new over every golden with INDIRECT or OFFSET.
- Old-vs-new differential over generated R1C1 texts from origins near every edge; each changed answer must be a wrapped relative part.
- Permanent test: the generator and the property (the wrapped answer equals the in-grid answer of the reduced offset).
