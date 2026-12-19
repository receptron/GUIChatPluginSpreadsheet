# chore: update agentcalc to 1.4.1

## Why

agentcalc 1.4.1 is a fix release: the standard normal CDF, `SORTINO`, the `STDEV` / `VAR` family at the ends of the
double range, and the Gaussian process fits' stopping rules. The plugin gets them by moving its pin.

## Change

1. `yarn add agentcalc@1.4.1 --exact`. The plugin imports agentcalc's internal modules, so the pin stays exact.
2. `docs/ChangeLog.md`: an Unreleased section names 1.4.1 and what it fixes.
3. No `SYSTEM_PROMPT` change and nothing to register: no function or argument was added.

## Verification

- `format:check`, `lint`, `typecheck`, `build` and `test`, each judged by its own exit code, plus `test:engine` and
  `test:dist`.

## Out of scope

- No release.
