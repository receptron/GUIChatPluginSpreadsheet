# Batch 2 of the deferred SYSTEM_PROMPT sentences (Part of #1274)

## Scope

Every sentence posted on #1274 for a PR that is merged and not applied in batch 1 (#1302):
the batch 1 "Remaining" list and every comment after it. Sentences for PRs still open are left for a later batch.

## Approach

- Check each sentence against main: the functions are registered, the examples answer over `EXAMPLE_TABLE`, and the
  behaviour it states is what the code does. Reword where it is wrong or out of date and say so in the PR body.
- Add each sentence as its own line of `SYSTEM_PROMPT_SENTENCES`, next to the sentence it extends; list edits go into
  the existing list sentences (pandas-style, significance).
- Restore the guard lists in `tests/engine/test_documentedFunctions.ts` the comments ask for (ANALYSIS_FUNCTIONS,
  SIGNIFICANCE_FUNCTIONS with PADJUST, the weighted functions' guard).
- Measure the joined prompt before and after with a small .ts file printing `SYSTEM_PROMPT.length`; report a bound
  that is exceeded instead of raising it.

## Not in scope

- Behaviour changes, README edits, or sentences for PRs still open.
