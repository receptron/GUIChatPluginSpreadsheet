# Import stripOuterParens from outerParens.ts (#970)

#963 moved `stripOuterParens` to the leaf `src/engine/outerParens.ts` and left a re-export in `condition.ts` so its
other importers stayed untouched during the `evaluator.ts` split. That split is finished.

## Change

- Every `import { stripOuterParens } from "./condition"` (or `"../condition"`) in `src/` becomes the same import from
  `outerParens`; `tests/engine/test_condition.ts` imports it from `outerParens.ts` too.
- `condition.ts` drops `export { stripOuterParens } from "./outerParens"`.
- Import lines only, so concurrent work in the same files merges cleanly.

## Verification

- The diff touches import lines only (checked by script).
- The built JavaScript is unchanged; test counts identical before and after; no import cycle in `src/`.
