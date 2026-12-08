# feat: conditional formats follow inserted and deleted rows and columns (#1099)

Part of #680 and #1099. #1162 moved every cell formula when rows or columns are inserted or deleted; conditional formats (#1152) landed at the same time and were not moved. The plan of #1162 says whichever of the two landed second adjusts the other: this is that change.

## The rule (pure, its own file)

`src/core/conditionalFormatShift.ts` — a sheet's `conditionalFormats` after the change, as Excel moves them:

- A rule's `range` (A1 on its own sheet) moves, grows or shrinks by the same rule as a reference (`withReferencesShifted`); a rule whose cells are all deleted is gone. Rules on other sheets keep their range.
- `formula`, and `value` / `value2` when written with `=`, have their references moved as a cell's are, from the rule's own sheet; a rule on another sheet reading the changed sheet (`Data!$B$3`) moves too.
- A rule formula is written for the range's top-left cell. When that cell is deleted, the formula is first rewritten for the first cell that survives (its relative references moved by the distance), then moved: `=$C2>$C3` over `A2:D20` stays `=$C2>$C3` over `A2:D18` after rows 2:3 are deleted, as Excel keeps it.
- Anything that is not a list, an entry that is not an object, a range that is no reference and a formula that is not text are kept as they are; reading them stays `conditionalFormat.ts`'s job.

`src/engine/referenceShift.ts` gains `withReferencesOffset` — a formula copied an offset away (relative parts move, `$` parts stay, sheet prefixes, 3-D spans, table columns in brackets and quoted text kept as written) — over the same reference reader as `withReferencesShifted`, for the re-anchoring. `ruleFormula.ts`'s own simpler reader is not used: it misreads 3-D spans and bracketed table columns, which is a separate fix for the View.

`withAxisChange` (`src/core/axisEdit.ts`) applies it to every sheet that has conditional formats.

## Decisions (recommended options, recorded on #680)

- One stored formula per rule, as Excel stores it: a relative reference whose distance from the top-left spans the change reads differently for the cells past the change afterwards. Excel does the same; the rule is not split.

## Proof

- Table cases both directions: insert above, inside and below a range; delete inside, at the top-left, the whole range; columns; whole-column and whole-row ranges; thresholds as formulas, numbers and text; formulas written without `=`; text in quotes; other sheets; input that is no rule.
- Generated against an index-by-index model: the new range is the bounding box of the surviving cells, the rule is gone when none survive, and the formula is the old one written for the first surviving cell and moved.
- Generated: inserting then deleting the same rows or columns gives every rule back.
- Mutation check: each rule inverted one at a time is killed by the tests.
