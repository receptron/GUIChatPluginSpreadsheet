# fix: bound the reply about malformed what-if requests (#1471)

Part of #1444.

## What was checked

- Through `executeSpreadsheet`, a `goalSeek` / `explain` / `profile` list of many `null` entries gives a short reply:
  `askedProblemsNote` already lists the first `ASKED_PROBLEMS_LISTED` lines and counts the rest. The parsers'
  `problems` arrays grow with the list, but the reply does not.
- The reply does grow in one case: a single `sensitivity` entry whose `inputs` list holds many malformed inputs.
  Each input adds a phrase to that entry's one line, and that line has no cap, so the reply grows with the list.
- Sibling lists inside an entry: `simulate` inputs are refused past a fixed count, but each listed input still
  adds a phrase; `tornado` inputs, `cells` lists and `values` lists are answered with one phrase each; goal seek,
  solve and scenario summary have a fixed set of fields.

## Rule

One pure function, `inputProblemsText` in `src/core/inputProblems.ts`: the problems of one entry's inputs, the
first few joined by `"; "`, then a count of the rest. It goes through `listedFew`, the shared rule the other
reply sections use. Used by the `sensitivity` and `simulate` parsers. Up to the cap the text is the same as before,
because the entry line already joins its problems with `"; "`.

`askedProblemsNote` keeps its output but is routed through `listedFewShown` instead of its own slice-and-count.

## Left out

- The parsers still return one line per malformed entry; the reply caps them in one place (`askedProblemsNote`),
  and its "and N more" count needs the full count.

## Tests

- `inputProblemsText`: empty, below, at and past the cap.
- Each parser through the real reply: a long malformed list (entries, and inputs of one entry) keeps the reply bounded.
- A generated-input property test with a printed seed and an env var to rerun it.
- A throwaway differential of the old and new `askedProblemsNote` and of the parsers below the cap.
