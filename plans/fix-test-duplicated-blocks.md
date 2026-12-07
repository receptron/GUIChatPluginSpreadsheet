# Remove duplicated blocks scoria reports in tests/ (#921)

## Scope

jscpd clones whose first file is under `tests/` (scoria keeps a capped sample of them as alerts):

    node_modules/.bin/jscpd . --min-tokens 50 --format typescript,tsx,javascript,jsx,vue \
      --ignore "**/.scoria/**,**/node_modules/**,**/dist/**,**/lib/**,**/build/**" --reporters json

Not here: oxlint findings (#914), knip unused exports, clones whose first file is under `src/`.

## Changes (test-only)

- A block copied between test files moves to one shared helper module under `tests/`, and each copy
  imports it (recorded-case readers and their NOT_YET suites, sheet builders, function lists,
  generators, small calculation helpers).
- A block repeated inside one file becomes a local function.
- Where the copies differed, the shared helper keeps each caller's behaviour (a parameter, not a
  merged guess), checked old-vs-new over generated inputs.

## Proof

- Per test file, tests / pass / fail counts from the whole engine suite (per-file node:test
  reporter) and from vitest are identical before and after.
- Spot-check: break the code under a few changed tests and see them fail.
- The jscpd command above lists no clone with a `tests/` first file that this PR set out to remove;
  what is left is listed with the reason in the PR.
