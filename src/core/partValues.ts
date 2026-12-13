// The values of a formula's parts, each evaluated where the formula is: the cell's formula is
// replaced by an internal call that records what each part comes to, and the cell's sheet is
// calculated once more. In the cell's own place, `ROW()` and a whole column read as they do there,
// which a part evaluated in some other cell would not.

import { calculateSheet, type FormulaValue, type FunctionDefinition, type SheetData } from "agentcalc/internal/index";
import { calculateWith, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { classifyThrownError } from "agentcalc/internal/formulaError";
import { spreadsheetError } from "agentcalc/internal/spreadsheet-errors";
import type { CellCoordinates } from "agentcalc/internal/cellCoordinates";
import { withCellValue } from "agentcalc/internal/sourceCell";

const RECORDING_NAME = "Z.EXPLAIN.PARTS";

/** A name for the recording call that no function of the workbook has, so none is hidden by it. */
export function recordingName(taken: ReadonlyMap<string, unknown>): string {
  const free = (suffix: number): string => {
    const name = suffix === 0 ? RECORDING_NAME : `${RECORDING_NAME}.${suffix}`;
    return taken.has(name) ? free(suffix + 1) : name;
  };
  return free(0);
}

function recordingFunction(name: string, recorded: FormulaValue[][]): FunctionDefinition {
  return {
    name,
    internal: true,
    handler: (args, context) => {
      // Recorded once: a cell reading the explained one does not calculate it again.
      if (recorded.length > 0) return 0;
      const evaluate = (part: string): FormulaValue => (context.evaluateValue ? context.evaluateValue(part) : context.evaluateFormula(part));
      recorded.push(
        args.map((part) => {
          try {
            return evaluate(part);
          } catch (error) {
            return spreadsheetError(classifyThrownError(error).display);
          }
        }),
      );
      return 0;
    },
  };
}

/** The sheets with the one cell's formula replaced by the recording call over `parts`. */
function withRecordingCell(sheets: SheetData[], sheet: number, at: CellCoordinates, call: string): SheetData[] {
  return sheets.map((each, index) => {
    if (index !== sheet) return each;
    const data = each.data.map((row) => [...row]);
    const row = data[at.row] ?? [];
    row[at.col] = withCellValue(row[at.col], call);
    data[at.row] = row;
    return { ...each, data };
  });
}

/** What each part of the formula at `at` on sheet `sheet` comes to, a table as its rows. */
export function partValues(sheets: SheetData[], sheet: number, at: CellCoordinates, parts: string[], functions: CustomFunctionSet): FormulaValue[] {
  const recorded: FormulaValue[][] = [];
  const name = recordingName(functions.definitions);
  const definitions = new Map(functions.definitions);
  definitions.set(name, recordingFunction(name, recorded));
  const changed = withRecordingCell(sheets, sheet, at, `=${name}(${parts.join(",")})`);
  const target = changed[sheet];
  if (!target) return [];
  calculateWith({ ...functions, definitions }, () => calculateSheet(target, changed, { skipFormatting: true }));
  return recorded[0] ?? [];
}
