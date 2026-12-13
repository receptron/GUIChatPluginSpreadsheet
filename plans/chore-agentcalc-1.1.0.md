# chore: use agentcalc 1.1.0 and drop the round-trip exclusions it fixes (#1788)

## Why

agentcalc 1.1.0 adds `describeFunction` and fixes two engine readings that the `.ods` round-trip
property test had to steer around:

- #1765 (agentcalc PR #15): a cell holding only spaces is text, not blank, through a reference.
- #1763 (agentcalc PR #16): brackets only group, so `SUM((IFERROR(B1:C1,"#")),1)` equals the bare form.

#1764 (a logical before `:` and a sheet name) is not fixed in 1.1.0.

## Change

1. `yarn add agentcalc@1.1.0 --exact` — the plugin imports agentcalc's internal modules, so the pin stays exact.
2. `tests/core/odsWorkbooks.ts`:
   - add a spaces-only text to `TEXTS` (was excluded for #1765);
   - drop the bracket-count filter in `storableFormula` (was there for #1763);
   - keep `LOGICAL_SHEET_SPAN` (#1764).

## Verification

- Run the `.ods` round-trip test with several fixed `ODS_ROUND_TRIP_SEED` values.
- Clean install (`rm -rf node_modules && yarn install --frozen-lockfile`), then format, lint, build, typecheck, test.

## Out of scope

- `docs/ChangeLog.md`'s 6.0.0 entry names `1.0.0`, which is what 6.0.0 shipped with; it stays.
- No release: publishing is a separate step.
