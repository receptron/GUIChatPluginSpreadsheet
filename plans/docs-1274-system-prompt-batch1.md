# SYSTEM_PROMPT guidance, batch 1 (Part of #1274)

Feature PRs no longer edit `SYSTEM_PROMPT` (src/core/definition.ts); they post the sentence they wanted on #1274.
This PR adds the first batch of those sentences.

## Steps

1. Split `SYSTEM_PROMPT` into an array with one sentence per source line, joined with `" "`. No change to the string:
   print it before and after from a small .ts file and compare the bytes. Own commit, before any addition.
   Every feature PR conflicted on the single line; with one sentence per line, additions touch separate lines.
2. For each proposal on #1274, apply it only if its PR is merged and the feature is on main (grep src/).
   Restore its names in the guard lists of tests/engine/test_documentedFunctions.ts.
   Edits to the same pandas-style sentence are merged into one coherent sentence.
3. Proposals whose PR is still open are listed in the PR body as the next batch; #1274 stays open.
4. Every example must answer without error over EXAMPLE_TABLE (the guard tests check this).
5. Comment on #1274 with what was applied and what remains.
