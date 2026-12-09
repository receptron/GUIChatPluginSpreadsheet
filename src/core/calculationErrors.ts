// The formula cells of a workbook that calculate to an error, for the reply to whoever made it.
// A workbook stores formulas, not results, so an agent that wrote `=VLOOKUP(…)` has no other way to
// learn it came out #N/A — in a stress test one handed over a workbook with 82 such cells, unaware.

import { calculateSheet, isSpreadsheetErrorValue, type SheetData } from "../engine";
import type { CalculatedSheet, CircularCell } from "../engine/types";
import { calculateWith, NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "../engine/customFunctions";
import { indexToColumn } from "../engine/parser";
import { errorOrigins, type ErrorCell, type ErrorOrigin } from "./errorOrigins";
import { filteredEngineSheetsOf } from "./filteredEngineSheets";
import type { SpreadsheetSheet } from "./types";
import type { IterationOutcome } from "../engine/iterativeCalculation";
import { namesWriter, type Workbook } from "./workbookCells";
import { cutText } from "./cutText";

/** How many erroring cells a reply names; the rest are counted. */
export const ERROR_SAMPLES = 5;
/** A formula is quoted up to this many characters, so the reply stays short whatever was written. */
export const FORMULA_QUOTE_LIMIT = 80;

const quoted = (formula: string): string => cutText(formula, FORMULA_QUOTE_LIMIT);

export interface CalculationErrors {
  count: number;
  /** `Summary!B4 = #N/A (=FORECAST.LINEAR(B3,Data!H2:H37,Data!D2:D37))` */
  samples: string[];
  /** How many cells the errors start from: below `count` when some cells take their error from another. */
  originCount: number;
  /** The cells errors start from, the one most others take their error from first, each with that count. */
  origins: string[];
  /** How many circular references there are: loops of cells that read each other, which show #REF!. */
  loopCount: number;
  /** The first loops, each its cells: `S!A1, S!B1`. */
  loops: string[];
  /** How the circular references were iterated, when iterative calculation is on and there are some. */
  iteration?: IterationOutcome;
}

const cellDescription = (cell: ErrorCell): string =>
  `${cutText(cell.sheet)}!${indexToColumn(cell.col)}${cell.row + 1} = ${cell.code} (${quoted(cell.formula)})`;

const describeOrigin = ({ cell, dependents }: ErrorOrigin): string =>
  dependents === 0 ? cellDescription(cell) : `${cellDescription(cell)}, which ${dependents} other formula cell(s) take their error from`;

const formulaOf = (cell: unknown): string | null => {
  const value = typeof cell === "object" && cell !== null && "v" in cell ? cell.v : cell;
  return typeof value === "string" && value.startsWith("=") ? value : null;
};

/** The formula cells of a calculated workbook whose value is an error, sheet by sheet in reading order. */
function erroringCells(sheets: SpreadsheetSheet[], calculated: { data: unknown[][] }[], namesWritten: Workbook["namesWritten"]): ErrorCell[] {
  return calculated.flatMap((result, index) =>
    result.data.flatMap((row, rowIndex) =>
      row.flatMap((value: unknown, colIndex) => {
        const formula = formulaOf(sheets[index]?.data[rowIndex]?.[colIndex]);
        if (formula === null || !isSpreadsheetErrorValue(value)) return [];
        return [{ sheet: sheets[index]?.name ?? "", row: rowIndex, col: colIndex, code: value.code, formula, reads: namesWritten(index, formula) }];
      }),
    ),
  );
}

const cellName = (cell: CircularCell): string => `${cutText(cell.sheet)}!${indexToColumn(cell.col)}${cell.row + 1}`;

const describeLoop = (cells: CircularCell[]): string => {
  const more = cells.length > ERROR_SAMPLES ? `, and ${cells.length - ERROR_SAMPLES} more` : "";
  return cells.slice(0, ERROR_SAMPLES).map(cellName).join(", ") + more;
};

/** The circular references the sheets' calculations met, each once: a sheet that reads another
 *  meets that sheet's loops too. */
function distinctLoops(calculated: CalculatedSheet[]): CircularCell[][] {
  const byCells = new Map<string, CircularCell[]>();
  calculated.forEach((sheet) => sheet.circularLoops?.forEach((cells) => byCells.set(JSON.stringify(cells), cells)));
  return [...byCells.values()];
}

/** Every formula cell whose calculated value is an error, with `functions` visible. Read from the
 *  calculation before display formatting, where an error is an error VALUE: a formula that returns
 *  the text "#N/A" is not one. */
export function calculationErrors(sheets: SpreadsheetSheet[], functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS): CalculationErrors {
  const engineSheets: SheetData[] = filteredEngineSheetsOf(sheets, functions);
  const calculated = calculateWith(functions, () => engineSheets.map((sheet) => calculateSheet(sheet, engineSheets, { skipFormatting: true })));
  const found = erroringCells(sheets, calculated, namesWriter(engineSheets));
  const sheetNames = sheets.map((sheet) => sheet.name);
  const origins = errorOrigins(found, sheetNames);
  const loops = distinctLoops(calculated);
  return {
    count: found.length,
    samples: found.slice(0, ERROR_SAMPLES).map(cellDescription),
    originCount: origins.length,
    origins: origins.slice(0, ERROR_SAMPLES).map(describeOrigin),
    loopCount: loops.length,
    loops: loops.slice(0, ERROR_SAMPLES).map(describeLoop),
    ...iterationOf(calculated),
  };
}

/** The sheets' iterations as one: converged only when every sheet's did, after the most iterations any took. */
function iterationOf(calculated: CalculatedSheet[]): { iteration?: IterationOutcome } {
  const outcomes = calculated.flatMap((sheet) => (sheet.iteration ? [sheet.iteration] : []));
  if (outcomes.length === 0) return {};
  return { iteration: { converged: outcomes.every((each) => each.converged), iterations: Math.max(...outcomes.map((each) => each.iterations)) } };
}

/** The sentence about iterated circular references, or "" when none were iterated. */
function iterationNote({ iteration }: CalculationErrors): string {
  if (!iteration) return "";
  const lead = " Iterative calculation is on, so circular references are calculated by iteration:";
  if (iteration.converged) return `${lead} they converged in ${iteration.iterations} iteration(s).`;
  return `${lead} they did not converge within the maximum of ${iteration.iterations} iteration(s), so their cells show the last iteration's values.`;
}

/** The sentence about circular references, or "" when there is none. */
function circularNote({ loopCount, loops }: CalculationErrors): string {
  if (loopCount === 0) return "";
  const more = loopCount > loops.length ? `, and ${loopCount - loops.length} more` : "";
  return ` ${loopCount} circular reference(s), cells that read each other round in a loop, show #REF!; break each loop: ${loops.join("; ")}${more}.`;
}

/** The sentences a reply carries about them, or "" when there are none. When some cells take their
 *  error from another, it names the cells the errors start from instead of the first few; each
 *  circular reference is named with its cells. */
export function calculationErrorsNote(errors: CalculationErrors): string {
  return errorCellsNote(errors) + circularNote(errors) + iterationNote(errors);
}

function errorCellsNote({ count, samples, originCount, origins }: CalculationErrors): string {
  if (count === 0) return "";
  const lead = `${count} formula cell(s) calculate to an error; fix any that are not meant to be errors before telling the user the spreadsheet is ready`;
  if (originCount === count) {
    const more = count > samples.length ? `, and ${count - samples.length} more` : "";
    return ` ${lead}: ${samples.join("; ")}${more}.`;
  }
  const more = originCount > origins.length ? `, and ${originCount - origins.length} more` : "";
  return ` ${lead}. The errors start in ${originCount} cell(s): ${origins.join("; ")}${more}.`;
}
