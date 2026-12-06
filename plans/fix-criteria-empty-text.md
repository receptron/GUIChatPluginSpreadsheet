# COUNTIF family: a formula's "" is empty text, not blank

Part of #680; issue #743.

## Rule (from Excel's recorded answers)

A criteria range cell is one of: blank, a formula's empty text (`=""`), or a value. Before, the first two were both read as `""` and matched alike.

| criteria | blank | empty text |
|---|---|---|
| `"="` | matches | does not |
| `"<>"` | does not | matches |
| `""` | matches | matches |
| a pattern of `*` only (`"*"`, `"=*"`) | does not | matches |
| its `<>` form (`"<>*"`) | matches | does not |
| anything else | as before | as before |

Recorded: formulon `countif_edges.golden.json` (`countif_notequal_empty_over_mixed`, `countif_equals_sentinel_over_mixed`, `countif_wildcard_star_over_mixed_empties`, `countif_empty_vs_formula_empty`, `countif_wildcard_star_alone_text_only`); IronCalc `COUNTIF__Rows` AB5–AB8, `COUNTIF__Columns` E28–H28, `COUNTIFS__Rows2` Y5–Y8. `"<>*"` is not recorded. It follows because `<>` is the exact negation of `=`.

## Change

- `src/engine/criteriaBlank.ts` (pure): a criteria's answers for a blank cell and for empty text, worked out from its text and from what its matcher answers for `""`.
- `criteriaMatchArg` (`registry.ts`): `matches("")` is now the blank answer, and `matchesEmptyText` is the empty-text answer.
- The criteria range reads now record which places hold a formula's empty text:
  - `CriteriaRange.emptyText` covers the dense read: a new `getCriteriaRangeCells` reader, plus the value-only index range, where every `""` is a formula's.
  - `SparseCells.emptyText` covers the sparse read past the sheet.
  - `rowsMatching`, `rowsMeetingAll`, `countMeetingAll`/`placesMeetingAll`/`placesMatchingWithValues` consult the record.
- A table a call answers (not a reference) keeps reading `""` as before.

## Verification

- Census old vs new: the IronCalc `"<>"&<"">` cases newly match, and no case that matched before stops matching. The formulon cases hold a stored `""`, which a cell here cannot keep, so they are pinned in a fixture with that cell left out and the count adjusted. Each cell's contribution is pinned by the recordings.
- Old vs new over generated criteria workbooks: every changed answer involves a formula's `""` cell, or a blank cell under a `*`-only pattern.
