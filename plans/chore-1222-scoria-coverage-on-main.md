# scoria: measure coverage on push to main only (#1222)

Part of #680.

## Why

`scoria / measure` runs `yarn run test:coverage` (the whole suite under c8) before scoria reads
`coverage/lcov.info`. On a pull request it is the longest job, longer than the rest of PR CI together
(per-step timings: `gh run view <scoria run id> --json jobs`), and it sits close to the reusable
workflow's own job timeout.

scoria's coverage probe only feeds the test-coverage score and the badge (`scoria.config.json` is in
`report` mode, and the badge is published only on a push to the default branch). The code scanning
findings a pull request is gated on come from the other probes, which do not read coverage.

## Change

`scoria.yml` passes `before: yarn run test:coverage` on `push` and an empty `before` otherwise, which the
reusable workflow skips. The reusable workflow itself is unchanged.

## Considered

Reusing one coverage run from the test jobs: the reusable workflow's measure job is read-only and holds no
token, and `before` is a plain shell command, so it cannot fetch another job's artifact.

## Verification

- On this PR, `scoria / measure` skips the coverage step, still uploads its SARIF, and exits 0.
- After merge, the push run on main still runs `test:coverage` and publishes the badge.
