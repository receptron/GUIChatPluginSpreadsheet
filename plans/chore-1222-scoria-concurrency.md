# scoria: cancel superseded pull request runs (#1222)

Part of #1222.

## Why

`scoria.yml` has no `concurrency:` block. Every push to a pull request leaves the scoria run for the
superseded head running or queued, including its `upload` job, which has sat queued for long stretches
and held merges. Agents have been cancelling stale runs by hand. `pull_request.yaml` already cancels
superseded runs.

## Change

A workflow-level `concurrency:` block in `scoria.yml`:

- `group: scoria-${{ github.ref }}` — a pull request run has `refs/pull/<n>/merge`, a push to main has
  `refs/heads/main`, so the two never share a group.
- `cancel-in-progress` is true only for `pull_request`. A run on main is never cancelled while it runs: it
  is the one that uploads main's code scanning results and publishes the badge.

The reusable workflow (`isamu/lab` `scoria-measure.yml`, pinned SHA) declares no `concurrency:` of its own,
so nothing clashes; it is unchanged.

## Side effect on main

With `cancel-in-progress: false` a group still holds one pending run: a newer push to main replaces a run
of the same group that has not started yet (the same trade `wide.yaml` makes). The newer commit's run
measures and publishes for main, and two main runs no longer push the badge branch at the same time.

## Verification

- Two commits pushed to the pull request in quick succession: `gh run list --workflow scoria.yml --branch
  <branch>` shows the first run cancelled and the second completing.
- After merge, the push run on main runs in group `scoria-refs/heads/main` and completes.
