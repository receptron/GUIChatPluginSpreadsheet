# Fix: the runaway guard misses alternatives that can match nothing (#798)

Part of #680.

## Problem

`tests/engine/test_regexRunaway.ts` fails for seed 602076: the guard lets
`^(?:(?:\d?|,?)[ab]𝒜?|\s{1,3}[ab]{1,3},)+$` through, and against thirty a's and a `!` it
backtracks for minutes. The time doubles with every extra character, so this is a real runaway,
not a budget that is too tight.

## Root cause

`backtracksWithoutEnd` refuses a group inside a repeat when two of its alternatives start alike.
"Start" was only the first character an alternative takes. An alternative that can match nothing
starts with whatever follows the group, so:

- two alternatives that can both match nothing (`(?:\d?|,?)`, `(?:|)`, `(?:(?=a)|(?=\w))`) give two
  ways to take an empty piece in every repeat;
- one that can match nothing beside one starting with what follows (`(?:a|)a`) splits the text as
  `(?:a|aa)` does, which the guard already refuses.

ECMAScript drops a repeat iteration that matched nothing once the minimum count is met, so a
group that may be skipped (`?`, `*`, `{0,n}`) adds no such ways; only a group with a minimum of at
least one does.

## Fix

In `src/engine/functions/regexRunaway.ts`, an alternative that can match nothing, in a group whose
minimum is at least one, starts with what follows the group and with a marker no character
matches. The existing "alternatives start alike" check then catches both shapes.

## Test

- Keep the clock seed; the failure message names the seed and the `RUNAWAY_SEED=<seed>` rerun.
- Pin the failing seeds from the sweep in their own `it`.
- Add the missed shapes to the RUNAWAY list, and skippable lookalikes to SETTLED.

## Verification

- Seed sweep over seeds 0..1999 plus the reported seed, old guard beside the new: every changed
  verdict is a newly refused pattern with this shape; no pattern the new guard lets through is slow.
