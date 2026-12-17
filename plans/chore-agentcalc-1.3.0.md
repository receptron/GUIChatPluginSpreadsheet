# chore: update agentcalc to 1.3.0

## Why

agentcalc 1.3.0 ships STRUVE (receptron/agentcalc#140, for agentcalc#83), the last function #1745
(special functions, round 2) waits on; the rest of #1745 came with agentcalc 1.2.0 (#1804).
It also ships QUADPROG, part of #1727; MINIMIZE's linear constraints (agentcalc#143) come with a later release.

## Change

1. `yarn add agentcalc@1.3.0 --exact`. The plugin imports agentcalc's internal modules, so the pin stays exact.
2. `docs/ChangeLog.md`: the Unreleased entry names 1.3.0 and the functions it brings.
3. `SYSTEM_PROMPT` (`src/core/definition.ts`) lists scipy.special's functions by name; STRUVE joins that list,
   and the numerical-functions list in `tests/core/test_documentedFunctions.ts` with it.
4. Nothing to register: the plugin's function list (`src/core/functionList.ts`, the View's catalog) is
   agentcalc's registry.
5. The README links agentcalc's `docs/functions.md` by section. 1.3.0 renames "Symbolic derivative and Taylor
   coefficients" to "Symbolic derivative, antiderivative and Taylor coefficients" (INTEG.TEXT); the README's link
   follows. Every other anchor is still present.

## Verification

- Clean install (`rm -rf node_modules && yarn install --frozen-lockfile`), then format, lint, build, typecheck, test.
- STRUVE and QUADPROG evaluated through the plugin's engine entry (`src/engine/publicApi.ts`), checked against
  `isRegisteredFunction` and the View's catalog.

## Issues

- Closes #1745.
- Part of #1727: MINIMIZE's linear constraints come with the next agentcalc release.

## Out of scope

- The other functions 1.3.0 adds are not added to `SYSTEM_PROMPT`; that is guidance work of its own.
- No release.
