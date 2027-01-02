# chore: agentcalc 1.6.1

## Goal

Update the formula engine `agentcalc` from 1.5.0 to 1.6.1, still pinned exactly.

## Steps

1. `yarn add --exact agentcalc@1.6.1`.
2. Clean install from the committed lockfile, then `yarn lint`, `yarn typecheck`, `yarn build`, `yarn test`.
3. If a test's expected value changes, check it against the 1.6.x release notes: an answer the notes say was fixed moves the expectation; anything else is reported upstream and the bump waits.

## Out of scope

- The `.ods` stored-spelling generator from #1867 stays: receptron/agentcalc#265 was closed as not planned.
- Publishing a new plugin version is a separate decision.
