# test: pin the accept and keepConfirmed cases left from the #1836–#1842 reviews (part of #1832)

## Scope

Non-blocking test gaps recorded on #1832 from the reviews of #1836 (accept), #1838 (dropUnknown), #1840 (keepConfirmed) and #1842 (confirming a column). The implementation already handles each; these tests make a regression fail. No production code changes.

## Cases

`tests/core/test_dataDescriptionAccept.ts`:
- `readFiles` reads the member names as given, whatever the caller does to the list afterwards.
- Every dropped member that changed is named in `FilesChangedError.paths`.
- Members in `derivedFrom` are matched by name, in any order.
- A rebuilt part moving to `table@3` is refused, as `table@2` already is.
- A kept part takes the rebuilt part's `kind`.
- Removing a part whose only unknown meaning is a `requires` is refused (for that `requires`, which is checked first).
- An answer correcting `comment`, `decimal`, `quote` or `encoding`.
- An answer setting a value on a field after the first is refused.
- A structural answer with `dropUnknown` on changed data is refused, writing nothing.
- Unknown keys named `__proto__`, `constructor` and `hasOwnProperty` are kept, and giving one another value is refused.
- A late token beside a valid `keepConfirmed` claim is a conflict, writing nothing.

`tests/core/test_dataDescriptionKeepConfirmed.ts`:
- A changed exclusion of the same length and a changed CSV setting other than the delimiter are refused; a present, unchanged field type is kept.
- A keep and an answer combined write the rebuilt values with both sets of names confirmed; a setting named by both is recorded once.
- The generated test also claims `column`.
- The two pure `applyAccept` refusal tests share one stored description.

## Verification

Each case's defect was put into the code and the new tests failed on it, except the late token beside a keep claim: with the early token check removed, the conditional write still refuses, so that case is held by `writeIf` as well.
