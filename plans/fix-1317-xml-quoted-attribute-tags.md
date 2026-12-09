# Data-table tags read past a `>` in a quoted attribute (#1317)

Part of #680.

## Defect

`src/core/xlsxDataTableImport.ts` found the `<Relationship>`, `<sheet>` and `<f>` tags of an opened .xlsx with
`<name\b[^>]*>`. A raw `>` inside a quoted attribute value (valid XML) ends the tag early, so its attributes after
the `>` are lost; a tag inside a comment, processing instruction or CDATA section is read as markup; and a part
full of `<f` openers with no `>` after them is scanned from each one to the end (quadratic).

Reproduced through `executeSpreadsheet` with `xlsx: { file }` (see the issue): a sheet name written
`name="In>Out"` lost the sheet's data table, and a commented-out `<f t="dataTable">` added a phantom one.

#1304 (merged while this was open) moved the `<Relationship>` and `<sheet>` scans onto the shared scanner
(`plainXmlMarkup` in `xmlLexical.ts`, then `elementsOf` in `xmlElements.ts`), which fixed the sheet-name case.
The `<f>` scan was left on the old pattern: the commented-out table, a `>` in an `<f>` attribute, and the
quadratic scan remain on main.

## Fix

`dataTablesInSheetXml` reads `<f>` the same way: `elementsOf(plainXmlMarkup(sheetXml), "f")`, attributes through
the shared `attributesOf`. No new scanner.

## Scope

After this, no `[^>]*>` scan over a user-supplied part remains in `src/core/`. Left out:

- The `[^>]*>` and `[\s\S]*?` patterns under `src/vue/` (`xlsxStyles`, `xlsxDataTables`, `xlsxTableParts`,
  `xlsxSheetLayout`, `xlsxConditionalFormats`, `sheetHeadings`, `sparklineCells`, `columnWidths`,
  `sheetLayoutView`, `markedCells`, `sortView`, `filterView`): they read markup SheetJS or this app wrote (the
  download, the rendered table), where attribute values are escaped, not a file a user supplies.
- `xlsxDropped.ts` and `odsDropped.ts` look for an element's start (`<name\b`) only; a quoted value cannot hold
  `<`, so the `>` defect does not apply. `xlsxDropped.ts` would note a dropped feature for an element inside a
  comment, which only adds a note; left for its own issue.

## Verification

- Main's `xlsxDataTableImport.ts` copied verbatim beside the new over generated parts, each written raw (raw `>`
  in values, single quotes, spaces around `=`, comments, PIs, CDATA) and plain. Property: new equals old on
  every plain part; new(raw) equals new(plain). The generator (`tests/core/xmlPartPairs.ts`) and the property stay
  as a permanent test, with a second property checking the read tags against what the generator wrote.
- Adversarial inputs (unclosed tags, quotes, sections; long whitespace) with elapsed time asserted.
