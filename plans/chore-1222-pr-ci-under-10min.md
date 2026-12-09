# PR CI under 10 minutes; no macOS on pull requests (#1222)

Part of #680.

## Measured (before)

Per-job and per-step timings come from `gh run view <id> --json jobs` on recent `Node.js CI` and `scoria`
runs (PR and push to main). What they show:

- Queue time dominates: every job waits for an org runner, and macOS cells wait far longer than the rest
  (the macOS concurrency cap is small and shared). A queued macOS cell holds the whole run open.
- Inside a job, `yarn run test:all` is nearly all of the run time, and within it `test:engine`
  (`tsx --test` over every `tests/**/test_*.ts`) is the cost. vitest and the script suites take seconds.
- typecheck, lint, format and build are seconds each, yet run on all six cells.
- `scoria / measure` reruns the whole suite under c8 and is the longest single job; it is covered by a
  separate PR, because it changes only `scoria.yml`'s `before:` input and can be reverted on its own.

## Change

`pull_request.yaml` (pull requests only):

- `checks` — ubuntu, Node 24: typecheck, lint, format:check, build, `npm pack` artifact. Once.
- `test` — ubuntu, Node 24, `test:engine` sharded with `--test-shard`; shard 1 also runs vitest and the
  script suites (`test:fixtures`, `test:calculator`, `test:evaluator`, `test:functions`, `test:scripts`).
- `test_windows` — windows, Node 24, the same shards, tests only. Defender stays on: a pull request
  supplies the code it would run unprotected.
- `concurrency` with `cancel-in-progress` on pull requests.
- Docs-only skip inside the jobs (`.github/actions/changed-scope`, copied from mulmoterminal): `checks`
  and Windows skip a change confined to `docs/`, `plans/` and `*.md`. The ubuntu tests always run, because
  `test_documentedFunctions.ts` reads `README.md`. No `paths-ignore` on these workflows.

`wide.yaml` (push to main, daily schedule, manual dispatch):

- The former six-cell matrix (ubuntu / windows / macOS × Node 24 / 26: install, typecheck, lint, format,
  build, every test script) and the Node 22 test job, unchanged in what they run.
- One pending run per ref and event; a newer push to main replaces a pending one, so merges do not pile up
  macOS cells. Not cancelled while running.
- A failed scheduled run files an issue (or comments on the open one) with the run URL. Generated-input
  tests already print their seed in the test name.

## Tradeoffs taken (recorded on #680)

- macOS and Node 22 / 26 move off pull requests to push-to-main plus daily, per the house CI guide.
  A Node-22-only or macOS-only break is found after merge, at the latest the next day, through the filed
  issue. A release branch can run `gh workflow run wide.yaml --ref <branch>` before publishing.
- Windows stays on pull requests, tests only, so path and fs portability bugs are still caught before merge.

## Verification

- The shards together run the same files as one unsharded run (file list union compared locally; test
  counts per shard in CI add up to the unsharded count).
- Every test script still runs on every PR on ubuntu, and on Windows; the wide run covers the rest.
- Before / after critical path from `gh run view --json jobs` on this PR's own runs.
