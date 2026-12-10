# feat: formula audit by Excel's error-checking rules (#1398)

Part of #1397.

## Ground truth

Microsoft: "Detect formula errors in Excel" (https://support.microsoft.com/en-us/excel/detect-formula-errors-in-excel)
and "Fix an inconsistent formula" (https://support.microsoft.com/en-us/excel/fix-an-inconsistent-formula). Rules taken:

- *Formulas inconsistent with other formulas in the region*: `=A4*B2` under `=A1*B1`..`=A3*B3` is flagged, the
  pattern calling for `=A4*B4`; `=SUM(A10:C10)` in D4 among one-row sums expects `=SUM(A4:C4)`.
- *Formulas which omit cells in a region*: `=SUM(D2:D4)` in D8 with D5:D7 holding data.
- *Formulas referring to empty cells*: only in an asked-for audit, since a sheet being built reads inputs not yet typed (a choice: the page does not state defaults).
- The hard-coded override the issue names is a sub-case of the first rule (a number where the pattern reads a cell).

## Design

- Pure rules, one file each: `formulaPattern.ts` (R1C1 key, copy), `formulaAreas.ts` (areas a formula reads),
  `patternBreaks.ts`, `omittedCells.ts`, `emptyReferences.ts`; they read a sheet through `AuditCells`.
- `formulaAudit.ts` builds `AuditCells` from the written sheets (no calculation for the always-on rules);
  `workbookAudit.ts` calculates only for an asked-for audit; `formulaAuditNote.ts` writes the note, capped.
- `audit` is read as `profile` is: the shared parser moves to `sheetsRequest.ts`.
- False positives kept out (each a note, never a refusal): a formula reading the run or read by it (totals,
  opening balances), a formula equal to its neighbour, a typed number at a run's end, formulas between a
  range and its total, one-cell ranges.

## Verification

- Microsoft's examples, one test per rule, both directions; a seeded property test (one mutated cell in a
  column of one relative pattern is named, and only it); old-vs-new reply differential over generated clean
  models and the bundled samples (identical); R1C1 key vs copy-and-compare differential; timing on a large sheet.
- Real app: demo dev server in Chromium.
