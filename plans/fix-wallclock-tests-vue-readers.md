# fix: HTML paste and date-text tests count the work instead of timing it (part of #1383)

## Problem

`tests/vue/test_htmlTokens.ts`, `test_htmlTable.ts` (two tests) and `test_dateTextForm.ts` assert a wall-clock budget (#1383, table on #1371). Under load they can fail with nothing wrong; on a fast machine they can pass with the guarded rule gone.

## What the tests guard

- `htmlTokens` / `htmlTokenizer`: one pass over any input. Where attributes end is worked out once for every place. The tag-name search and the look for attributes' ends only move forward. A declaration with no `>` left is not searched for one.
- `htmlTable`: placing a table stops at the first row that takes it past the cap. Reading it is the tokenizer's pass.
- `styleText`: the tokenizer's pass, plus one search for style end tags.
- `dateTextForms`: partial forms are pruned at each run (one year, one month, one day), and a text of more runs than any date is not searched.

## Change

Uses the `WorkMeter` from `src/core/workMeter.ts` (#1390):

- `htmlTokenizer`, `htmlTokens`, `htmlTable`, `styleText` and `dateTextForms` take an optional meter. No caller passes one.
- Each search tells the meter its reach. Placing tells it each column looked at or covered. The date search tells it the partial forms tried at each run.
- Two small extractions so each piece stays short and metered:
  - `textEnd` in the tokenizer (one search where there were two identical ones);
  - `styleEndFinder` in `styleText`.
- The tests replace the clocks with `workBudget`:
  - the tokenizer reads at most five times per character, on the old inputs and on generated texts;
  - the HTML table reads at most six times per character, the refused table included;
  - the date search tries at most the runs cubed, and nothing for a text past the limit.
- The run limit is tested at its edge: a text of exactly the limit is read, and one run more tries nothing. The test owns the figure.

## Evidence required

- Old-vs-new differential of `htmlTokens`, `htmlTable`, `styleText` and `dateTextForms`, with and without a meter, over generated texts and fragments.
- Mutations that restore each regression turn the tests red:
  - the tag-name stop searched again per tag;
  - attributes' ends looked for from the start per tag;
  - a declaration searched with no `>` left;
  - placing past the cap;
  - pruning only at the end;
  - the run limit one higher, one lower, or removed.
