# fix: CSV and unlocked-range tests count the work instead of timing it (part of #1383)

## Problem

`tests/core/test_csvParse.ts` ("reads a huge field") and `tests/core/test_xlsxUnlockedRanges.ts` (`lastWins` over many overlapping spans) assert a wall-clock budget (#1383, table on #1371). Under load they can fail with nothing wrong; on a fast machine they can pass with the guarded rule gone.

## What the tests guard

- `parseCsv`: every search starts at the cursor and the cursor only moves on, so the searches read each character at most once (the line count of an unclosed quote reads up to it once more).
- `lastWins`: each column is set once, and each walk to the next unset column is shortened for later walks.

## Change

Uses the `WorkMeter` from `src/core/workMeter.ts` (#1390):

- `parseCsv(text, delimiter, meter?)`: the cursor carries the meter, told each search's reach, and the line count's reach for an unclosed quote.
- `lastWins(spans, width, meter?)`: `unsetFrom` tells the meter the columns each walk visits.
- Tests replace the clocks with `workBudget`:
  - the huge field is read within the text's length;
  - a new test reads many short quoted fields and rows within the text's length, and an unclosed quote within twice it;
  - `lastWins` visits within a few columns per column and span.

## Evidence required

- Old-vs-new differential of `parseCsv` (every delimiter, with and without a meter), `detectDelimiter` and `lastWins` over generated inputs.
- Mutations that restore each regression turn the tests red:
  - a field searched from the text's start;
  - a quote searched from the field's opening;
  - the line count taken per row;
  - no path shortening;
  - every column of a span visited.
