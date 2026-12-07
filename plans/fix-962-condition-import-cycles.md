# Break the condition.ts import cycles (#962)

Code-scanning alerts #804 and #805 (scoria circular-dependency) report two cycles, both closing through
`stripOuterParens` in `src/engine/condition.ts`:

- `condition.ts` → `blankOperands.ts` → `condition.ts`
- `condition.ts` → `blankOperands.ts` → `percentOperator.ts` → `errorLiterals.ts` → `condition.ts`

## Change

- New leaf `src/engine/outerParens.ts` holding `stripOuterParens` and the generator it walks with,
  `unquotedIndices` (exported, since `splitComparison` in `condition.ts` walks with it too). It imports nothing.
- `condition.ts` imports both from the leaf and keeps `stripOuterParens` in its exports (`export { … } from`),
  so the many other importers — `evaluator.ts` among them, which is being split in parallel — stay untouched.
- `blankOperands.ts` and `errorLiterals.ts`, the two cycle members, import from the leaf.

## Verification

- Moved bodies byte-identical to the originals (diff of the extracted text).
- No cycle left in `src/` (import-graph script over `.ts` and `.vue`; madge on `src/engine`), before and after.
- `yarn quality` no longer reports #804 / #805.
- Test counts per suite identical before and after; full check chain green.
