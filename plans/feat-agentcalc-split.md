# Move the engine into agentcalc (#1554, with #1582 part 2)

## Goal

The calculation engine leaves this repository for its own package, `agentcalc` (receptron/agentcalc). The plugin depends on it, and the plugin's published entries keep working unchanged.

## agentcalc (its own repository)

- History carried over with `git filter-repo` from this repository's main. The paths kept:
  - `src/engine`, `tests/engine` and `tests/api`;
  - the generators under `tests/tools` that write engine fixtures;
  - `docs/engine.md`, `docs/engine.api.md` and `docs/functions.md`.
- The tests that import `src/core` or `src/vue` stay here, and so do the generators and fixtures that only `tests/core` reads.
- The entries:
  - `agentcalc` is today's `./engine`;
  - `agentcalc/custom-functions` is today's `./engine/custom-functions`;
  - `agentcalc/internal/*` exposes every other engine module.
- The build emits one file per module (ESM, CommonJS, declarations), so an internal module and the entries share one module instance and one function registry.
- Semver covers the two entries, which the API report guards. The internal subpath is outside the contract.
- Version 1.0.0. The user publishes it before this plugin.

## The plugin

- `src/engine` keeps only `publicApi.ts` and `publicCustomFunctions.ts`, each re-exporting the matching agentcalc entry. `./engine` and `./engine/custom-functions` stay as they are in `exports`.
- Every other import of an engine module, in `src`, `demo` and `tests`, becomes `agentcalc/internal/<module>`. A script does the rewrite, resolving each path to its file, so a directory import becomes `<dir>/index`.
- Vite treats `agentcalc` as external, as it does QuickJS, so the host resolves one copy of the registry. The QuickJS dependencies leave the plugin, because only the engine loads them.
- The tests under `tests/engine` that drive `src/core` or `src/vue` move to `tests/core`, with their helpers. The fixtures only `tests/core` reads move to `tests/core/fixtures`, with their generators' output paths.
- `test_documentedFunctions` keeps its checks of the model guidance and samples. The check of `docs/functions.md` moves to agentcalc, along with the page.
- The API report, the engine script suites and their package scripts move to agentcalc. `knip.json`, the CI test action and the workflows follow.
- Docs:
  - `docs/engine.md` keeps the plugin's export table and points to agentcalc's documentation.
  - The README links to agentcalc for functions and the engine API.
  - THIRD_PARTY_NOTICES keeps the plugin's own entries.
- Version 6.0.0, with a ChangeLog entry that explains how to migrate.

## Order

1. agentcalc is ready: built, tested, packed and smoke-tested from the tarball.
2. This PR is verified locally against the packed tarball, while the committed dependency is `agentcalc@1.0.0`, pinned exactly because the plugin uses `agentcalc/internal/*`, which semver does not cover.
3. The user publishes agentcalc. Then the lockfile is resolved, CI runs, and engine commits merged since the import are carried into agentcalc before this PR merges.
4. The user publishes the plugin.

## Tests

- All suites pass against the tarball: the engine suites as moved, plus `test:dist`, which imports `./engine` and `./engine/custom-functions` through the re-export.
- `yarn dev` in a real browser shows no white screen and no console error.
