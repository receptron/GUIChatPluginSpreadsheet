# fix: break the engine's import cycles (#913)

## Problem
scoria's circular-dependency probe (madge) reports import cycles in `src/engine`. Each ring is closed
by a type that a low-level module reads back from a high-level one (see #913 for the edges).

## Plan
Move each closing declaration into a leaf module that imports nothing from the ring, and point every
importer at the leaf (no re-exports):

| declaration | from | to |
|---|---|---|
| `class BlankElement` | `blankElement.ts` | `blankElementClass.ts` |
| `CellCoordinates` | `registry.ts` | `cellCoordinates.ts` |
| `ValueOnlyRange` | `registry.ts` | `valueOnlyRange.ts` |
| `SparklineChart` and the option types/key lists it is built from | `functions/sparkline-math.ts` | `functions/sparklineChart.ts` |
| `NumericPairs` | `functions/analysis-math.ts` | `functions/numericPairs.ts` |
| `Complex` | `functions/complex-math.ts` | `functions/complex.ts` |

`BLANK_ELEMENT` stays the one instance of the one class, so `instanceof` reads are unchanged.

## Verification
- madge / `yarn quality`: no circular-dependency finding.
- `yarn test:engine`, `yarn test:fixtures`, `yarn test`: identical pass/fail counts before and after.
- Old/new differential: every census golden evaluated on the old tree and the new tree, answers compared whole.
