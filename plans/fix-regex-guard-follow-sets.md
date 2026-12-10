# fix: the runaway-regex guard shares follow sets instead of copying them

Closes #1393. Part of #1383.

## Problem

`backtracksWithoutEnd` (src/engine/functions/regexRunaway.ts) gives each node of a sequence the set of
characters that may follow it. `slidingIn` built each set as a fresh union of the node's start with the
set after it. On a run of nodes that can match nothing (`^x₁?x₂?…x_n?$` with distinct characters) the
set grows by one per node and each union copies it, so the guard's work grows with n². A group repeated
more than once (`(?:xy)*`) copies the set again to add its own start, and so does an alternative that can
match nothing, inside a repeat. Measured from a REGEXTEST formula and with the `Work` counter (#1389): the steps divided by n² stay constant as n doubles.

## Approach

- A follow set becomes a list of layers read together (`Follow`). `slidingIn` walks the sequence from the
  right once: it scores each node against the follow set as it stands, then adds the node's start to the
  run's own layer (a node that can match nothing) or starts a new run over the node's start (one that
  cannot). Nothing below the top layer is copied.
- A group matched more than once puts its start on top of the follow set as one more layer.
- Membership asks each layer; the layers grow with nesting, not with the sequence's length.
- The count is the same sum, taken right to left; it stops once a node slides without end, as before.
- Inside a repeat, an alternative that can match nothing was given a copy of the follow set, to compare
  the alternatives' starts. The same answer is reached without the copy: the starts compared as they
  are, then two such alternatives, or one beside another whose start the follow set holds
  (`^(?:(?:x₁|)(?:x₂|)…(?:x_n|)a)+$` copied it once per group).

## Proof

- Old `regexRunaway.ts` copied verbatim beside the new one, both run over generated patterns (mixed atoms,
  classes, escapes, groups, lookarounds, quantifiers, long runs of optional characters, repeated
  groups and groups that can match nothing; `gu` and `gui`): every answer identical. The count is in the PR.
- Not covered by "identical": a pattern nested so deeply that walking it overflows the stack is refused,
  and the depth where that starts depends on stack frames. It was never fixed: the old code answers the
  same deep pattern both ways in one process, before and after the JIT warms up.
- `tests/engine/test_regexRunaway.ts`: the long-pattern test gains the three shapes, each held to the
  steps-per-character bound read from the `Work` counter. Putting the copying back turns it red.
