# Split the four src/engine files over scoria's 500-line limit

Issue: #952. scoria's `god-file` rule reports `src/engine/registry.ts`, `src/engine/calculator.ts`,
`src/engine/evaluator.ts` and `src/engine/functions/lookup.ts`.

## Approach

One PR per file, merged in sequence so each starts from the previous one's main.

Each split moves code by responsibility into a new module; nothing is rewritten.

- **registry.ts** → `elementwiseFunctions.ts` (the names evaluated element by element over an array,
  `isElementwise`) and `criteriaMatching.ts` (`parseCriteria`, `equalityCriteria`, `criteriaMatchArg` and
  their helpers). Importers switch to the new modules; `registry.ts` re-exports nothing.
- **functions/lookup.ts** → the XLOOKUP / XMATCH match rules into their own module. The
  `functionRegistry.register` calls stay in `lookup.ts`, in the same order, so the registry's order is unchanged.
- **evaluator.ts** → groups of top-level helpers (operand outcomes, reference answering, argument reading)
  into their own modules.
- **calculator.ts** → `openSheet` is one closure; groups of its inner functions move into factories in their own
  modules, which are handed the shared state and return the same functions. The inner function bodies are
  moved unchanged.

## Constraints

- No behaviour change, no change to the published API (`src/index.ts`, `src/core`, `src/vue` exports), no
  scoria config or baseline edits.
- No import cycle: a new module may import from the file it left, never the reverse at the same time.
  Checked with `npx madge --circular --extensions ts src/engine`.

## Proof (per PR)

- `test:engine`, `test:fixtures` and vitest run before and after with every `*_SEED` fixed; pass counts identical.
- A script extracts every top-level declaration (and, for calculator.ts, every declaration inside the
  closure) from the old and new trees and compares the text; every moved one is byte-identical.
- `yarn quality` no longer reports the file.
