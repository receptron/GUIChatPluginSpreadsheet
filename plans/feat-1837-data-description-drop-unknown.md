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
  - **Replacement**: an unknown property, extension or annotation given a different value by the rebuilt reading, inside `table@1` too (its dialect, and fields and exclusions. Items have no identity, so they are matched exactly (a bipartite matching, whatever the order, in `itemMatching.ts`: candidates indexed by entry text (keys sorted, `-0` apart from `0`, at most a short fixed length and `MAX_JSON_DEPTH` levels, since stored values have no depth cap and V8 hashes a long string by its length alone; an entry past that is not indexed and is compared directly), equal needs sharing one list, a greedy first pass, then augmenting paths searched breadth first without recursion, so long lists neither overflow the stack nor compare a pair twice; a matching has a fixed step budget, `MAX_MATCH_STEPS`, charging each comparison by the size of the values it walks on both sides, a string by its length and comparing a need only with the fewest candidates one of its entries selects, and past it `accept` refuses, writing nothing, because lists crafted to make exact matching slow or large are not worth guessing about — the user chose this over chasing each worst case): nothing is lost when every stored item carrying unknown content has a rebuilt item of its own holding it all, and then the rebuilt items are kept as given. When something is lost, each rebuilt item's content under the stored items' unknown keys must be part of one stored item of its own; values recombined across items, reused, or changed are a replacement. Keys no stored item held are the rebuilt reading's own). Always refused.
  - **Meaning**: an unknown `requires`, or another version of a known extension, stored or rebuilt. Always refused.
  - A loss refusal says that dropping needs `dropUnknown`.

## Decisions

- **`dropUnknown` drops; it never replaces.** A value the rebuilt reading gives for a key this writer does not know is not a loss the user agreed to, so it stays refused.
- **Unknown meaning still blocks.** Invariant 4 separates data (may be dropped) from meaning (blocks), so `requires` and `table@2` are refused with or without `dropUnknown`, even on a part being removed.
- **No new merge code.** The merge already writes the rebuilt reading in place of what is lost; only the refusals are gated.
- **Bound like other recovery decisions (§5 line 68).** The rebuilt reading is the operation the user was shown: the caller keeps it with the pending question and passes it unchanged, and `accept` writes exactly it. The token fixes the stored description it applies to, and `derivedFrom` fixes the files.
- **`derivedFrom` snapshots hold only `sha256` and `bytes`**, as `readFiles` gives them, so a caller cannot carry content into the write through them (true with or without `dropUnknown`).
- **Detaching an input with unknown content** is a loss of that content, so it needs `dropUnknown` together with `detachInputs`.

## Tests

`tests/core/test_dataDescriptionAccept.ts`: each loss refused without `dropUnknown` and written with it, the result checked; replacement and meaning refused with it, on kept and removed parts and dataset-wide; refusals write nothing.

`tests/core/test_dataDescriptionDropUnknown.ts`, over generated descriptions: `dropUnknown` changes only a refusal that asked for it, what it lets through is refused for nothing unknown, and the written description holds no unknown content with a value other than the stored one, a kept object keeps its unknown content outside `table@1`, and once a field value is lost no other field takes on a value beyond those stored.
