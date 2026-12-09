# Type-check tests/ (#1318)

Part of #1222.

## Problem

`yarn typecheck` ran `vue-tsc --noEmit` over `tsconfig.json`, which includes `src/` and `demo/` only. Tests run
through `tsx`, which strips types without checking them, so a type error in `tests/` was caught nowhere.

## Change

- `tsconfig.tests.json` extends `tsconfig.json`, includes `tests/**/*.ts`, and adds Node's types.
- `typecheck` runs `vue-tsc -p tsconfig.tests.json` after the existing check, so CI's `Lint, typecheck, build` job
  covers the tests with no workflow change.
- `@types/node` is a devDependency, at the major of `engines.node`.
- Every error this surfaced is fixed as a type fix:
  - `noPropertyAccessFromIndexSignature`: index-signature reads written with brackets.
  - The engine reads a sheet written with plain values, value-less cells and null gaps (`normalizeData` keeps them),
    but `SheetData.data` said `SpreadsheetCell[][]`. It is now `SourceCell[][]`, and the places that replaced a
    cell's value go through `withCellValue`, which a differential run showed agrees with the spread it replaces on
    every field the engine reads.
  - Test inputs are typed as stored values (`StoredCellValue`), answers as calculated ones (`CellValue`).

## Verification

- `yarn typecheck` (both runs), `yarn lint`, `yarn build`, `yarn test`.
- The changed test files run green; CI runs the full suite.
- `ci-timing.sh` before and after for the `Lint, typecheck, build` job: it must stay off the critical path.
