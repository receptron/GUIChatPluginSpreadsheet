# Public API reference for the plugin: TSDoc, the reached types exported, TypeDoc on GitHub Pages (#1781)

The public entries are `.` (the same module as `./core`, `src/core/index.ts`) and `./vue` (`src/vue/index.ts`).
`./engine` and `./engine/custom-functions` re-export agentcalc, which has its own reference
(https://receptron.github.io/agentcalc/, receptron/agentcalc#2). Every change here is additive: nothing public is
removed or renamed, and no runtime behaviour changes.

## Exports

- `JsonSheet`, `SimulationDistributionName` and `SheetObjectField` are reached by published types and are not
  exported. They are added to `./core` as type-only exports; `SimulationDistributionName` gains `export` in
  `types.ts`. The set is closed by TypeDoc's `validation.notExported`.

## Doc comments

- Every export of `./core` and `./vue`, and every property of the published types.
- The meanings of the tool's arguments come from `TOOL_DEFINITION`'s JSON schema and `docs/edit-ops.md`, so the
  comments and what a model is told agree. `SYSTEM_PROMPT` and `TOOL_DEFINITION` get a doc comment, and their
  content does not change.
- The entry headers' stale package name (`@anthropic/guichat-plugin-spreadsheet`) is corrected.
- `src/index.ts` and `src/vue/index.ts` carry `@module`, so the site names the modules `@gui-chat-plugin/spreadsheet` and
  `@gui-chat-plugin/spreadsheet/vue`.

## TypeDoc

- `yarn add -D typedoc` (0.28, which supports TypeScript 6.0), `typedoc.json`, and `yarn docs`, writing `api-docs/`
  (gitignored).
- Entry points: `src/index.ts` (the package root, which re-exports `./core` whole) and `src/vue/index.ts`. The `./engine` entries are not documented again.
  - The README, which is the site's index page, links agentcalc's reference for them.
  - `externalSymbolLinkMappings` sends references to agentcalc's types to agentcalc's site.
  - eslint keeps the root to `export * from "./core/index"` and `./core` free of a default export, so the root's
    `export *` carries all of `./core` and the reference built from the root covers both.
  - `tests/package/test_docsEntryCoverage.ts` checks `package.json`'s `exports` against `typedoc.json`'s `entryPoints`:
    each export is documented by an entry point or classified as outside the reference with a reason.
- Validation: `notExported`, `notDocumented` and `invalidLink`, with `treatWarningsAsErrors`. Nothing public may hide from it:
  - `requiredToBeDocumented` adds modules and namespaces;
  - `excludeInternal` and `excludePrivate` are off;
  - `@hidden` and `@ignore` are not modifier tags, so either one is an unknown tag and fails the build;
  - `packagesRequiringDocumentation` includes agentcalc, so a declaration re-exported from it needs a comment too.
- The gate is for a forgotten comment or export in an ordinary change. Constructs written to evade it (a comment of tags only, an
  anonymous parameter type, a re-exported third-party type) are left to review.
- Property comments say what a field is. Defaults, limits and edge rules stay in `TOOL_DEFINITION`'s schema and `docs/edit-ops.md`, which the type comments link, so the two cannot drift apart.
- `.vue` files: TypeDoc compiles with plain TypeScript, which cannot read a single-file component. The components'
  exports are documented on the re-export in `vue/index.ts`, and their types come from the shim vue-tsc uses.

## CI and Pages

- `pull_request.yaml`'s checks job gains a `yarn docs` step.
- `pages.yaml` builds on every push to `main` and deploys (no manual trigger):
  - top-level `contents: read`;
  - `pages: write` and `id-token: write` on the deploy job only;
  - `persist-credentials: false`.
- Pages must be enabled in the repository settings (Source: GitHub Actions). That is an admin setting, left to a person.

## Verification

- Clean install, then `yarn docs` with no warning.
- Open the built site and check the index, both modules, `SpreadsheetArgs`, `SpreadsheetEdit` and `plugin`.
- Break each rule once and see `yarn docs` fail: a missing comment, an unexported reached type, a dangling link.
- The usual checks: format, lint, typecheck, build, tests, `test:dist`, and scoria.
