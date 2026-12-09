# Type-check tests/ (#1318)

Part of #1222.

## Problem

`yarn typecheck` ran `vue-tsc --noEmit` over `tsconfig.json`, which includes `src/` and `demo/` only. Tests run
through `tsx`, which strips types without checking them, so a type error in `tests/` was caught nowhere.

## Change

Two PRs, in order:

1. #1324: src types widened to the cells and nulls the engine already reads (`SourceCell`, `withCellValue`,
   and the helpers that handle `null`). Its own plan: `plans/fix-1324-source-cell-types.md`.
2. This one:
   - `tsconfig.tests.json` extends `tsconfig.json`, includes `tests/**/*.ts`, and adds Node's types.
   - `typecheck` runs `vue-tsc -p tsconfig.tests.json` after the existing check, so CI's
     `Lint, typecheck, build` job covers the tests with no workflow change.
   - `@types/node` is a devDependency, at the major of `engines.node`.
   - Every error this surfaced is fixed in the tests as a type fix, keeping every case:
     - `noPropertyAccessFromIndexSignature`: index-signature reads written with brackets.
     - Test inputs typed as stored values (`StoredCellValue`, `SourceCell`), answers as calculated ones (`CellValue`).
     - Where a test feeds `null` the code handles on purpose, the src type was widened in #1324 rather than
       the case removed.

## Verification

- `vue-tsc -p tsconfig.tests.json` reports no error; `yarn typecheck` runs both projects.
- `yarn test` and `yarn test:engine` pass with every case the tests had before.
- `ci-timing.sh` before and after for the `Lint, typecheck, build` job: it must stay off the critical path
  (the Windows test shards).
