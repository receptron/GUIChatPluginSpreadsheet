# Data description step 2c-2a: `dropUnknown` in `accept` (#1837)

Spec: receptron/gui-chat-protocol#57, Revision 25, §5 line 85 (preservation) and invariant 4 ("unknown data survives, unknown meaning blocks"). Builds on `accept` (#1835).

## Change

- `accept.ts`: `AcceptOptions` gains `dropUnknown?: boolean`, passed to `applyAccept` in its context.
- `acceptEdit.ts`: the refusals are split by what they protect.
  - **Loss**, which `dropUnknown` lets through:
    - a removed part or member carrying content this writer does not know;
    - a kept or dataset-wide table whose unknown content no rebuilt one keeps (fields and exclusions included);
    - a stored snapshot holding more than the hash and size, when its bytes changed;
    - an input holding unknown content, when inputs are detached.
  - **Replacement**: an unknown property, extension or annotation given a different value by the rebuilt reading. Always refused.
  - **Meaning**: an unknown `requires`, or another version of a known extension, stored or rebuilt. Always refused.
  - A loss refusal says that dropping needs `dropUnknown`.

## Decisions

- **`dropUnknown` drops; it never replaces.** A value the rebuilt reading gives for a key this writer does not know is not a loss the user agreed to, so it stays refused.
- **Unknown meaning still blocks.** Invariant 4 separates data (may be dropped) from meaning (blocks), so `requires` and `table@2` are refused with or without `dropUnknown`, even on a part being removed.
- **No new merge code.** The merge already writes the rebuilt reading in place of what is lost; only the refusals are gated.
- **Bound like other recovery decisions (§5 line 68).** The token fixes the stored description, and so exactly which objects are dropped; `derivedFrom` fixes the files.
- **Detaching an input with unknown content** is a loss of that content, so it needs `dropUnknown` together with `detachInputs`.

## Tests

`tests/core/test_dataDescriptionAccept.ts`: each loss refused without `dropUnknown` and written with it, the result checked; replacement and meaning refused with it; refusals write nothing.
