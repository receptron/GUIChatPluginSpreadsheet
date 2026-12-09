# Data-table tags read past a `>` in a quoted attribute (#1317)

Part of #680.

## Defect

`src/core/xlsxDataTableImport.ts` finds the `<Relationship>`, `<sheet>` and `<f>` tags of an opened .xlsx with
`<name\b[^>]*>`. A raw `>` inside a quoted attribute value (valid XML) ends the tag early, so its attributes after
the `>` are lost; and a tag inside a comment, processing instruction or CDATA section is read as markup.

Reproduced through `executeSpreadsheet` with `xlsx: { file }` (see the issue): a sheet name written
`name="In>Out"` loses the sheet's data table, and a commented-out `<f t="dataTable">` adds a phantom one.

## Fix

- `src/core/xmlElements.ts`: `openingTags(text, names)`, every opening or self-closing tag of the names, read with
  the same opening-tag pattern `xmlElements` uses (a quoted value may hold `>`, never `<`). Unlike `xmlElements` it
  needs no closing tag, as the old scan did not.
- `src/core/xmlLexical.ts`: `decodedXml` moved here from `xlsxDataTableImport.ts` (it is lexical, and the ODS files
  already import it), and `xmlAttributes(text)`, the attribute reader `odsContent.ts` used, shared.
- `xlsxDataTableImport.ts`: each part goes through `plainXmlMarkup` and `openingTags`, attributes through
  `xmlAttributes` (both quote styles, spaces around `=`).

## Scope

Changed: the three tag scans in `xlsxDataTableImport.ts`; `odsContent.ts` now calls the shared attribute reader
(same pattern, moved). Left out:

- The `[^>]*>` and `[\s\S]*?` patterns under `src/vue/` (`xlsxStyles`, `xlsxDataTables`, `xlsxTableParts`,
  `xlsxSheetLayout`, `xlsxConditionalFormats`, `sheetHeadings`, `sparklineCells`, `columnWidths`,
  `sheetLayoutView`, `markedCells`, `sortView`, `filterView`): they read markup SheetJS or this app wrote (the
  download, the rendered table), where attribute values are escaped, not a file a user supplies.
- `xlsxDropped.ts` and `odsDropped.ts` look for an element's start (`<name\b`) only; a quoted value cannot hold
  `<`, so the `>` defect does not apply. `odsDropped.ts` already strips comments; `xlsxDropped.ts` would report a
  dropped feature for an element inside a comment, which only adds a note, and is left for its own issue.
- `odsContent.ts` and `odsCellText.ts` already read quoted attributes correctly.

## Verification

- Old functions copied verbatim beside the new over generated parts: each generated part comes in a raw form
  (raw `>` in values, single quotes, spaces around `=`, comments, PIs, CDATA) and a plain form. Property: new(raw)
  equals old(plain) equals new(plain); new equals old on every plain part. The generator and the property stay as
  a permanent test.
- Adversarial inputs (unclosed tags, quotes, comments; long whitespace) with elapsed time asserted.
