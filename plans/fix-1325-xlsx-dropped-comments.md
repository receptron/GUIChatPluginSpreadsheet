# xlsx import: an element inside a comment reported as a dropped feature (#1325)

Part of #680.

## Defect

`droppedFeatures` (`src/core/xlsxDropped.ts`) tests each worksheet's raw text for `<mergeCell`,
`<conditionalFormatting` and `<dataValidation`, so one inside a comment, processing instruction or CDATA section
adds "Not kept from the file: …" to the reply for a feature the file does not have.

## Fix

Test the text `plainXmlMarkup` gives (comments and processing instructions out, CDATA escaped), as `odsDropped.ts`
and the other xlsx readers do. The element patterns are unchanged: they look for an element's start, and a
quoted value cannot hold `<`, so a `>` in a value does not matter here.

## Verification

- Reproduction through `executeSpreadsheet` (see the issue) before and after.
- Old beside new over generated worksheets, written raw (features also inside comments, PIs, CDATA) and plain:
  new equals old on every plain sheet, new reads raw as plain, and both equal the features the generator wrote.
  The generator and the property stay as a test.
- A sheet of section starts that never close, with elapsed time asserted.
