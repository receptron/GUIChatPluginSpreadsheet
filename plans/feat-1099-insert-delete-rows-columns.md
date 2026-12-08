# feat: insert and delete rows and columns, every reference adjusted (#1099)

Part of #680. Neither the tool nor the View can insert or delete a row or column; an agent adding a row in the middle of a table has to rewrite every formula itself.

## The rule (pure, its own file, tested exhaustively)

`src/engine/axisShift.ts` — where an index span (one cell's row, a range's rows, a whole-row range; or the same for columns) goes when `count` rows or columns are inserted before, or deleted from, index `at`. As Excel moves references:

- Insert: an index at or past `at` moves by `count`. A span's ends move independently, so inserting strictly inside a span grows it; inserting at its first index moves it whole; inserting just past its end leaves it.
- Delete: an index before the deleted block stays; one past it moves back by `count`. A span loses the deleted part (an end inside the block moves to the block's edge); a span wholly inside the block, or a single cell inside it, is `#REF!`.
- Absolute (`$`) and relative references move the same way: `$` only matters when a formula is copied.
- Past the grid: a single cell or a span's first end pushed past the last row or column is `#REF!`; a span's last end is held at the grid's edge (`A5:A1048576` stays reaching the last row).

`src/engine/referenceShift.ts` (references found by `src/engine/formulaReferenceSpans.ts`) — a formula's text with each reference to the changed sheet moved by that rule, read over `formulaTokens` so text in quotes is left alone (Excel leaves INDIRECT's text too). A reference names the changed sheet when it has no sheet prefix and the formula is on that sheet, or when its prefix names it (any case, quoted or not). Ranges are read with spaces around `:` as the engine reads them. A deleted reference is written `#REF!`, keeping its sheet prefix (`Data!#REF!`) as Excel does. References that do not move keep their text exactly. Whole-column references (`A:C`) are untouched by row changes, whole-row references (`2:5`) by column changes. A word followed by `(` is a call (`LOG10(`), not a cell.

`src/core/axisEdit.ts` — the workbook with the change made on one sheet: its cells (values, formats, styles) moved, cells in deleted rows or columns gone, and every formula on every sheet rewritten. An insert that would push a written cell past the grid is refused, as Excel refuses it.

## Decisions (recommended options, recorded on #680)

- 3-D references (`Jan:Mar!A1`) are left as written: Excel moves them only when the rows are inserted in every sheet of the span at once, which a single-sheet change is not.
- Defined names and conditional formats are not on main when this starts; whichever lands first, the other adjusts them by the same rule.
- Tool surface: fit into the in-place edit tool of #1128 (`path` + `edits`) as ops `insertRows`, `deleteRows`, `insertColumns`, `deleteColumns`, each with a `range` written as Excel selects rows or columns (`Data!5:7`, `B:C`; read by `src/core/axisRange.ts`), applied in order with the others, rather than a second tool. A cell an earlier edit of the call wrote or cleared moves with the change; deleting a row or column an earlier edit wrote is a conflict. #1128 has not landed when this is ready, so the ops are added here if it lands during review, else in a follow-up PR; this PR carries the engine rule, the workbook change and the range reader.
- `deleteSheet` turning references to the deleted sheet into `#REF!` (left open by #1128) is a follow-up: it needs its own rule for 3-D spans that lose an end sheet.
- The View's header menu is a separate change (it can be reverted on its own); this PR is the engine and tool.

## Proof

- Table-driven cases of Excel's documented rules, both directions (insert, delete; inside, at, just before, just past a range; absolute; whole columns and rows; other sheets; quoted names; text in quotes; deleted to `#REF!`; grid edge).
- Property, against an independent model over generated small grids: a reference's new span is the bounding box of where its surviving cells went, `#REF!` exactly when none survive.
- Property: inserting rows then deleting the same rows gives back every formula and value.
- Property: every formula's calculated value is unchanged at its new place after inserting rows or columns (formulas built from references and SUM over ranges).
- Mutation check: each rule inverted one at a time is killed by the tests.
