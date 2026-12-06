# perf: win back the cost of reading formulas as Excel does (#672)

## Where the time goes

#671 added `readAsExcel` (in `calculator.ts`): tokenize, check operator placement, rewrite range chains
naming a sheet, rewrite references past the grid. Measured by cutting `readAsExcel` off after each step
and running `yarn bench crossSheets 2000 calculate` interleaved with the pre-#671 main:

- the off-grid rewrite is the largest share, then the range-chain rewrite;
- the operator check and the tokenizer are the smallest shares.

A token cache keyed by formula text was the obvious lever but is the wrong one here: every formula
text in the benchmark is distinct, so a calculation gets no hits, and tokenizing is the smallest share.

## Change

Shortcuts in front of the two rewrites, each equivalent by construction:

- `withOffGridReferencesAsNames`: `isOffGrid` consults the known names only to rule a token out, so
  with no names known it finds a superset of the tokens it finds otherwise. If it finds none, nothing
  is rewritten: return the body before building runs or binding names.
- `withRangeChainsOnOneSheet`: a body without `:` has no chain of two parts or more; a run with no `!`
  after its first `:` has no part after its first naming a sheet, which `chainOnOneSheet` leaves as
  written. Skip both before splitting into parts.

`calculator.ts` is not touched (another branch works there).

## Verification

- Old (68b3455) and new engines side by side over generated workbooks, including formulas #671
  refuses (`**`, `,` outside brackets, references past XFD or row 1048576) and range chains naming
  sheets; compare every cell value and error list. Mutation-check the harness.
- Benchmarks `crossSheets` and `lookups`, interleaved against the pre-#671 main and 68b3455.
- `yarn format && yarn lint && yarn build && yarn typecheck && yarn test && yarn test:engine && yarn quality`.
