# Iterative calculation for intentional circular references (#1237)

Excel's "Enable iterative calculation" (File > Options > Formulas): a circular reference is calculated
again and again, each pass starting from the values the last one left, until no value changes by more
than the maximum change or the maximum number of iterations is reached. Finance models use it for
interest on an average balance.

## Setting

- Stored in the workbook as `iterativeCalculation: { enabled, maxIterations?, maxChange? }` on a sheet;
  the workbook's setting is the first sheet's that has one (Excel keeps one setting per workbook).
  Defaults are Excel's (`iterateCount` 100, `iterateDelta` 0.001, ECMA-376 CT_CalcPr). A count outside
  Excel's 1..32767 or a change that is negative or not a number falls back to the default.
- Read by a pure reader (`src/engine/iterationSettings.ts`), carried to the engine on `SheetData` by
  `toEngineSheet`, so every caller of `calculateSheet` gets it without new arguments.
- Saved with the sheet (the file stores sheets as they are); the .xlsx download writes
  `<calcPr iterate="1" iterateCount=… iterateDelta=…/>` into `xl/workbook.xml`, and the .xlsx import reads
  `calcPr` back onto the first sheet.

## Engine

Off (the default) nothing changes: the iteration path is entered only when the setting is on and the
existing detection has found loops. Loops still show #REF! when it is off.

On: the loop cells the existing trace finds are calculated pass by pass (`src/engine/iterativeCalculation.ts`,
pure: the pass loop, the change measure, the stop rule):

- Order within a pass: Microsoft documents only that "Excel calculates circular references
  sheet-by-sheet without considering dependencies" (Excel performance: tips for optimizing performance
  obstructions). Cells within a sheet are not documented; the recommended option is taken: rows top to
  bottom, each row left to right, recorded on #680. So a pass calculates the loop cells sheet by sheet
  in workbook order, each sheet's in reading order; a loop cell read before its turn in the pass reads
  the value the last pass left (0 before the first), and after its turn the value this pass gave it.
- Stop: after a pass in which every loop cell changed by no more than the maximum change (a number by
  its difference; any other value must stay the same), or after `maxIterations` passes, never more.
- The calculated sheet carries `iteration: { converged, iterations }`; the reply says whether the
  circular references converged and in how many iterations, in place of the #REF! note.

## Tests

- Pure: the stop rule, the pass count never past the limit (generated limits and non-converging
  loops), the change measure.
- Engine: Excel's known answers (`=A1+1` with 100 iterations is 100), interest on an average balance
  converging, a loop across two sheets, the order within a pass.
- Off: old-vs-new differential over generated workbooks including generated cycles, every answer and
  error identical.
- Round trip: the setting through save, the xlsx download's `calcPr`, and the xlsx import.
