# fix: the runaway-regex guard shares follow sets instead of copying them

Closes #1393. Part of #1383.

## Problem

`backtracksWithoutEnd` (src/engine/functions/regexRunaway.ts) gives each node of a sequence the set of
characters that may follow it. `slidingIn` built each set as a fresh union of the node's start with the
set after it. On a run of nodes that can match nothing (`^x₁?x₂?…x_n?$` with distinct characters) the
set grows by one per node and each union copies it, so the guard's work grows with n². A group repeated
more than once (`(?:xy)*`) copies the set again to add its own start. Measured from a REGEXTEST formula
and with the `Work` counter (#1389): the steps divided by n² stay constant as n doubles.

## Approach

- A follow set becomes a list of layers read together (`Follow`). `slidingIn` walks the sequence from the
  right once: it scores each node against the follow set as it stands, then adds the node's start to the
  run's own layer (a node that can match nothing) or starts a new run over the node's start (one that
  cannot). Nothing below the top layer is copied.
- A group matched more than once puts its start on top of the follow set as one more layer.
- Membership asks each layer; the layers grow with nesting, not with the sequence's length.
- The count is the same sum, taken right to left; it stops once a node slides without end, as before.

Left as it is: `startsOfAlternatives` still unions the follow set into an alternative that can match
nothing, inside a repeat. That union is reached only in a repeat, where such a run makes the pattern
refused at the first node scored.

## Proof

- Old `regexRunaway.ts` copied verbatim beside the new one, both run over generated patterns (mixed atoms,
  classes, escapes, groups, lookarounds, quantifiers, long runs of optional characters and repeated
  groups; `gu` and `gui`): every answer identical. The count is in the PR.
- `tests/engine/test_regexRunaway.ts`: the long-pattern test gains both shapes, each held to the
  steps-per-character bound read from the `Work` counter. Putting the copying back turns it red.
