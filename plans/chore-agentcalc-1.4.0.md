# chore: update agentcalc to 1.4.0

## Why

agentcalc 1.4.0 ships linear constraints in MINIMIZE and MAXIMIZE (receptron/agentcalc#143), the last part of #1727
that the plugin waits for. It also ships the fix for #1813's .ods round trip (receptron/agentcalc#287).

## Change

1. `yarn add agentcalc@1.4.0 --exact`. The plugin imports agentcalc's internal modules, so the pin stays exact.
2. `docs/ChangeLog.md`: the Unreleased section names 1.4.0 and what it changes.
3. `SYSTEM_PROMPT` (`src/core/definition.ts`): the MINIMIZE sentence gains the constraint arguments, `"slsqp"`, an example,
   and the warning that the search can stop short without an error.
4. Nothing to register: the plugin's function list is agentcalc's registry.

## Verification

- Clean install (`rm -rf node_modules && yarn install --frozen-lockfile`), then format, lint, build, typecheck and
  every test suite.
- The constraint formulas evaluated through the plugin's engine entry (`src/engine/publicApi.ts`).
- `ODS_ROUND_TRIP_SEED=537032` on `tests/core/test_odsRoundTrip.ts`, which fails on 1.3.0.

## Out of scope

- LAMBDA (nonlinear) constraints are receptron/agentcalc#148.
- No release.
