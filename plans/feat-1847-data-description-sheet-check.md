# Data-description trial, step 5 (#1847)

Checking a workbook reading's sheet against the bytes (receptron/gui-chat-protocol#57, Revision 25, §7 `sheet`, §6). No tool or prompt change.

## Files

- `dataDescription/cellsCheck.ts`: the `CheckCells` type and `cellsVerdict`, which asks a check only for a reading that names cells to check, and treats no check, a throwing check or an answer of another shape as unknown. The check gets copies, and its answer is copied out, so a check reusing one answer object cannot change an earlier verdict.
- `dataDescription/readVerified.ts`, `confirm.ts`, `accept.ts`, `importData.ts`: an optional last `checkCells` argument.
- `dataDescription/table1.ts`: `isCsvFormat` and `readingPlaces`.
- `table1Cells.ts` (outside the description module, as it needs SheetJS): `checkTable1Cells`, the spreadsheet's check for `table@1`.

## Decisions

- **The check is passed in, not built in.** The description module stays free of any reader, so it can move to gui-chat-protocol as it is; the plugin that knows an extension supplies its check. This is the generic mechanism / plugin-defined structure split the owner asked for.
- **Without a check, nothing changes.** A reading of a non-CSV file, or naming a sheet, stays unverified, and `accept` refuses it with the same reason as before. This was run old against new over generated datasets reaching every state, with no difference.
- **With a check, matching bytes and present cells give `fresh`. Absent cells make the description `invalid`** (§7), naming why. Unknown leaves the primary unverifiable. Changed bytes are stale and the check is not asked. A workbook input is checked the same way.
- **Inputs naming one file are checked once (its id in any letter case), and checks run one at a time**, so a description repeating a workbook input cannot multiply copies and parses.
- **`importData` refuses absent cells** and lets unknown through, since `readVerified` then reports the reading unverified. **`accept` refuses absent and unknown**, checking the accepted reading against the primary bytes it reread. Without a check, the refusal of unchecked cells stays where it was among the edit's reasons, so `accept` behaves exactly as before; with a check, absent or unknown cells are refused after the edit.
- **`checkTable1Cells`**: a CSV reading naming a sheet is absent (a CSV has none). For anything else, the workbook opener itself answers: the bytes are named by what they hold, following SheetJS's `parse_zip` in its order and finding parts as it does (any letter case, `/` or `\` throughout): a compound file is an .xls; a zip holding a manifest or `objectdata.xml` is an .ods, opened only when exactly one entry (duplicates counted) is the `content.xml` the .ods checks read; one holding `Index/Document.iwa`, or lacking `[Content_Types].xml` (where SheetJS may read a nested package), is unknown; the rest is an .xlsx, and the worksheets opening them gives are the sheets. Bytes the opener refuses (too large, unpacking too far, too many repeated .ods cells, damaged) are unknown. So a sheet is present exactly when opening the file would show it, and the opener's limits and checks hold. A workbook reading with CSV settings is absent, whatever its media type says. A reading naming no sheet is absent (a workbook has no default sheet); a named sheet must match a worksheet name exactly. A hand-written reader of sheet names was tried and dropped: each round found another way its names differed from what opening shows.
- **A workbook input is checked before its verdict**, so an input whose description names a sheet its matching bytes lack is unverified, and recovery stops, even when its reading also changed.

## Tests

`tests/core/test_table1Cells.ts`: sheets found in .xlsx, .xls and .ods by exact name, names with XML entities or a quoted `>`, an .xlsx missing a sheet's part, agreement with opening on odd .xlsx packages, an .ods with huge repeats (also inside a package with an .xlsx part) unknown, named ranges and other namespaces' tables not sheets; absent verdicts; unknown for text, an oversized real workbook, a damaged package and a non-workbook file; `readVerified` fresh only with a check, invalid on an absent sheet, the check not asked on changed bytes, a throwing or odd check treated as unknown, the check given a copy, a workbook input; `importData`, `confirm` and `accept` with a check. Each rule was broken on purpose and a test failed, except the size and unpacked limits checked before listing a package's parts: the opener refuses the same bytes afterwards, so only a real oversized package would show the difference. The opener's own unpacked limit can be passed through a zip's local headers; that is #1849, and this check inherits its fix.
