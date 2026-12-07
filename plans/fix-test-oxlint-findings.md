# Clear scoria oxlint warnings in tests/ (#914)

## Scope

oxlint rules scoria reports under `tests/`: `consistent-function-scoping`, `no-array-sort`,
`no-array-reverse`, `no-shadow`, `no-map-spread`, `prefer-set-has`. The full population, not only
the open alerts (scoria keeps a capped sample of what oxlint prints):

    node_modules/.bin/oxlint -D correctness -W suspicious -W perf --format json tests

Not here: knip unused exports, jscpd duplicates, src/ findings, and the other oxlint rules in tests/.

## Changes (test-only)

- A helper that captures nothing moves to module scope, renamed when the name is taken there.
- `[...xs].sort()` / `.reverse()` on a copy becomes `toSorted()` / `toReversed()`.
- A shadowing name is renamed.
- Spread inside `map` becomes `Object.assign` onto a fresh object or `concat`/`with` for arrays.
- A membership array read with `includes` becomes a `Set` read with `has`.

## Proof

- Per test file, tests / pass / fail counts from the whole engine suite (custom per-file node:test
  reporter) and from vitest are identical before and after.
- Spot-check: break the code under a few changed tests and see them fail.
- The oxlint command above reports none of these rules under tests/ afterwards.
