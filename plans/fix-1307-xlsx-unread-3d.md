# fix #1307: an unread 3-D reference in an exported formula

Outside the functions that read a 3-D reference (spanReach.ts), the engine answers `Jan:Mar!A1` with an error of its
own choosing; Excel recalculates to its own. The download must not write such a formula with that answer cached.

- Rule: `excelStoredFormula` refuses a formula whose lone 3-D references are not all read, asking the engine's own
  classification (`readsEverySpan`, threeDReferences.ts). Every exported formula passes through it: cells, conditional
  formats, validations, defined names, and the replace check of formulas Excel reads.
- A refused cell formula is written as its answer, as any formula Excel would read differently.
- Kept: a span passed through IF/CHOOSE to a reader (`SUM(IF(TRUE,Jan:Mar!A1,0))`).
- Tests: test_xlsxFormula (both directions), test_xlsxCells (download read back).
