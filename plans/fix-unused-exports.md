# Clear scoria unused-export alerts (#912)

knip (through scoria) reports symbols exported but imported by no other module.

## Rule per symbol
- Used inside its own file → drop `export` only.
- Used nowhere → delete it, and whatever only it used.
- Reachable from the published API (`src/index.ts`, `src/core/index.ts`, `src/vue/index.ts`, `package.json` "exports") → keep and report. None of the alerted symbols is: `src/engine/index.ts` re-exports `registry.ts`, but it is internal and not a package entry.

## Deletions
- `criteriaArg` (`src/engine/registry.ts`): no caller; every criteria function goes through `criteriaMatchArg`.
- `tests/engine/functionValueForms.ts`: the formula generator (`generatedFormula`, `FORMS`, the form lists, `operand`, `VALUES`) was never imported; `test_functionValues.ts` uses only `FUNCTION_NAMES`, `LAMBDAS` and `functionValue`.

## Proof
- `yarn test:engine`, `yarn test:fixtures`, `yarn test` pass/fail counts identical on `origin/main` and on the branch.
- `yarn build`: the export lists of every generated `.d.ts` under `dist` compared before/after; the only differences are the symbols above, none of them in a package entry's `.d.ts`.
- `yarn quality` no longer reports these alerts.
