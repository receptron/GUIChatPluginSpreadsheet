# fix: a spilled range reference to a blocked anchor is #SPILL! (#906)

Part of #680, census row 7.

## Problem

With C1 `=SEQUENCE(3)` blocked by a value in C2, `=INDEX(C1#,1)` is `#SPILL!` in Excel (Mac ja-JP); the
engine answers `#REF!`, as it does for every anchor that answered into no area.

## Approach

- A pure rule `src/engine/spillReadFailure.ts`: an anchor showing `#SPILL!` gives `#SPILL!`, any other
  `#REF!` (a cell holding no formula: `=B1#` with B1 a constant is `#REF!`, recorded).
- `anchorArrayReference` (referenceCalls.ts) answers it when the anchor has no answered area, so
  `C1#`, `ANCHORARRAY(C1)` and every function reading them see `#SPILL!`.

## Verification

- Census old vs new over every golden holding `#` spill references or ANCHORARRAY.
- Old-vs-new differential over generated sheets with an anchor blocked, spilling, scalar, erroring or
  constant, read through `#` by several functions; every change is a blocked anchor now `#SPILL!`.
