# Unused exports under src/ (full knip list)

Issue: #924

scoria uploads a capped subset of knip findings, so alerts keep reappearing as old ones close. This
clears the whole list knip reports for `src/` when run the way scoria runs it
(`knip --reporter json --no-progress --no-exit-code`), exported types included.

## Rules (same as #917)

- Used in its own file → drop only `export`.
- Used nowhere → delete.
- Reachable from `src/index.ts`, `src/core/index.ts`, `src/vue/index.ts` or package.json `exports` → keep and report.

## Verification

- knip lists no `src/` exports or types afterwards.
- The export lists of `dist/index.d.ts`, `dist/core/index.d.ts`, `dist/vue/index.d.ts` (resolved
  through the type checker) are identical before and after.
- Dropping `export` changes no runtime code; the built JS bundles are compared before and after.
- Full check chain (format, lint, build, typecheck, test, test:engine, quality).
