# Data-description trial, step 2c-2b (#1839)

Keeping confirmations through `accept` (receptron/gui-chat-protocol#57, Revision 25, §5 line 71 and invariant 3). It builds on 2c-2a (#1837). It stays internal to the plugin.

## Rule

§5 line 71: structural changes clear the confirmations of the parts they touch, "except where the caller established that the same cells hold the same property". Invariant 3: after `accept`, only properties re-derived unchanged from the same cells stay confirmed, and a sheet switch with no byte change clears them.

## Decisions

- **The caller establishes; `accept` checks what it can.** Whether two readings cover the same cells needs the reader, so `accept` does not decide it. The caller passes `keepConfirmed`, in the shape of an answer without `set`. For each kept part, it names the settings and field properties it established are re-derived unchanged from the same cells.
- **A claim `accept` can disprove makes the call invalid** (`TypeError`), as an answer that does not fit does. It is never silently narrowed, so a caller's mistake surfaces. The checks:
  - the part is kept: its id is in both the stored and the rebuilt reading;
  - the property is in the stored `confirmed` list;
  - its stored and rebuilt values are equal. Both absent counts as equal only for settings whose absence is itself a reading (`exclude`, `missingValues`) and for a field's `type` and `unit`;
  - the part's `sheet` is the same on both sides (invariant 3's sheet switch);
  - a field is matched by column on both sides, and exactly one field must read that column on each, so neither a field that moved column nor array order decides.
- **What is kept is added after clearing.** `accept` clears every `confirmed` list it writes, as in 2c-1, then adds the kept names and the `answer` names.
- **The dataset-wide table stays cleared.** No answer addresses it, so nothing can be named to keep.
- **Binding is unchanged** (§5 line 68): the token fixes the stored confirmations, and `derivedFrom` fixes the files the caller compared.
- **Usable on stale data.** Unlike `answer`, `keepConfirmed` needs no `fresh` state: recovering after the bytes changed is where it matters.

## Tests

- Each check, in both directions: a claim that holds keeps the name, and each way a claim fails is refused with nothing written.
- Names not claimed are cleared; claimed and answered names combine.
- A generated property: on random stored and rebuilt readings and random claims, `accept` either refuses, or every confirmation it writes was claimed (and holds) or answered.

## Files

- `keepConfirmed.ts` (pure): `keptProblem(storedParts, rebuiltParts, keep)`.
- `acceptEdit.ts`: `AcceptContext.keepConfirmed`; after assembly the kept names are recorded, then the answer.
- `accept.ts`: `AcceptOptions.keepConfirmed`, checked like `answer` (names only).
- `sameValue` moves from `acceptEdit.ts` to `checks.ts`, unchanged, so the new file can use it without importing `acceptEdit.ts`.
