# chore: update agentcalc to 1.2.0

## Why

agentcalc 1.2.0 (on npm since 2026-12-14) ships engine work three plugin issues wait on:

- #1745 (special functions, round 2): AIRY, FRESNEL, SICI, SHICHI, DAWSON, ERFINV, ERFCINV, ERFCX,
  SPHBESSELJ, SPHBESSELY, HERMITE, LAGUERRE, CHEBYSHEVT, CHEBYSHEVU, JACOBIP, GEGENBAUER and GAUSSNODES.
  STRUVE is not in it (agentcalc#83).
- #1726 (IMPUTE): mean, median, most_frequent and knn. `"iterative"` is not in it.
- #1744 (matrix round 3): MKRON, MCOND, MNULL and MORTH. MLOGM, MSQRTM, MSCHUR, MHESS and MPOLAR are not in it.

## Change

1. `yarn add agentcalc@1.2.0 --exact`. The plugin imports agentcalc's internal modules, so the pin stays exact.
2. `docs/ChangeLog.md`: an Unreleased entry naming the engine update and the functions it brings.
3. Nothing to register: the plugin's function list (`src/core/functionList.ts`, the View's catalog) is
   agentcalc's registry, and the README links agentcalc's `docs/functions.md`, whose section anchors are unchanged.
4. `SYSTEM_PROMPT` is frozen (#1274): the guidance sentence goes to #1274 as a comment.

## Verification

- Clean install (`rm -rf node_modules && yarn install --frozen-lockfile`), then format, lint, build, typecheck, test.
- Each function the three issues list, evaluated through the plugin's engine entry (`src/engine/publicApi.ts`)
  and `executeSpreadsheet`, checked against `isRegisteredFunction` and the View's catalog, values compared with scipy.

## Issues

- None of the three is fully delivered by 1.2.0. The maintainer moved the rest of #1744 to
  receptron/agentcalc#258 and IMPUTE `"iterative"` to receptron/agentcalc#259, so this PR closes #1744 and #1726.
- #1745 stays open: STRUVE merged in receptron/agentcalc#140 after 1.2.0 and comes with the next release.

## Out of scope

- The .ods round-trip exclusion kept for #1764 (fixed in 1.2.0) stays; dropping it is a test change of its own.
- The pivot `showAs` options 1.2.0 adds (#1490) need plugin work (schema, field editor, xlsx export).
- No release.
