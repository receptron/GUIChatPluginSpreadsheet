# fix: the XML scanners' linearity tests count the work instead of timing it (part of #1383)

## Problem

Four test files assert that a scan over adversarial input finishes within a wall-clock budget:
`tests/core/test_xmlLexical.ts`, `test_xmlElements.ts`, `test_xlsxDataTableImport.ts`, `test_xlsxDropped.ts`.
Under load such a test can fail with nothing wrong; on a fast machine it can pass with the guarded rule gone (#1383, table on #1371).

## What the tests guard

Each guards that a scan stays linear on malformed markup:

- `plainXmlMarkup` (`src/core/xmlLexical.ts`): every search starts where the last one ended, and a section never closed ends the scan, so the searches together read the text once.
- `xmlElements` (`src/core/xmlElements.ts`): closing tags are found in one pass first; each opening tag then looks up its closing tag in that list, and the list is only walked forward.
- `dataTablesInSheetXml` / `worksheetParts` and `droppedFeatures` compose the two.

## Change

- `src/core/workMeter.ts`: a `WorkMeter` callback (steps taken) and `unmetered`, its default.
- `plainXmlMarkup`, `xmlElements`, `elementsOf`, `dataTablesInSheetXml`, `worksheetParts` and `droppedFeatures` take an optional meter, told the characters each search moves over, the closing tags passed and each look. Callers that pass none are unchanged.
- `tests/core/workBudget.ts`: a meter with a limit that throws once the limit is passed, so a quadratic scan fails at once instead of running on.
- The tests replace each clock with a work budget stated by the test as reads per character of input:
  - `plainXmlMarkup` reads exactly the text's length (asserted equal), on the old inputs and on generated texts.
  - `xmlElements` reads under three times the length, on the old input, a new input with many closed elements of one name, and generated texts.
  - `dataTablesInSheetXml` / `worksheetParts`: between two and four reads per part (the lower bound proves the part goes through the one-pass element scan).
  - `droppedFeatures`: exactly one read to leave out sections plus one per feature looked for.

## Evidence required

- Old-vs-new differential over generated markup for every changed function, with and without a meter.
- Mutations that restore each regression (a search per opener, a rescan from each unclosed section, a finder that restarts, closing tags indexed per look, a pattern in place of the element scan, a lazy comment pattern) turn the tests red.

## Limits

A meter sees the searches a scan makes, not the backtracking inside one regular-expression match. The input of spaces between attributes is kept, but its budget counts the search, not the pattern's backtracking.
