// The step every what-if answer takes: write numbers into copies of a workbook's cells, calculate,
// and read other cells. The workbook itself is never changed.
// Also how a reply answers a list of such requests: a few run, the rest counted.

import { calculateSheet, type SheetData } from "../engine";
import { calculateWith, type CustomFunctionSet } from "../engine/customFunctions";
import { cellName } from "./explainText";
import { withCellValue } from "../engine/sourceCell";
import { calculatedWorkbook, enteredAt, formulaIn, isBlankStored, type NamedCell, type Workbook } from "./workbookCells";
import type { SpreadsheetCellValue, SpreadsheetSheet } from "./types";

/** A value to write into one cell. */
export interface CellValue {
  cell: NamedCell;
  value: SpreadsheetCellValue;
}

/** A cell's name with its sheet's always: `Inputs!B1`. */
export const fullName = (workbook: Workbook, cell: NamedCell): string => cellName(workbook.sheets[cell.sheet]?.name ?? "", cell.row, cell.col, "");

export const sameCell = (a: NamedCell, b: NamedCell): boolean => a.sheet === b.sheet && a.row === b.row && a.col === b.col;

/** Why a cell cannot be one that `changer` writes numbers into, or null when it holds a number or is blank. */
export function changingCellProblem(workbook: Workbook, cell: NamedCell, changer: string): string | null {
  const stored = workbook.sheets[cell.sheet]?.data[cell.row]?.[cell.col];
  const name = fullName(workbook, cell);
  if (formulaIn(stored) !== null) return `${name} holds a formula; ${changer} changes a cell that holds a number`;
  const entered = enteredAt(workbook, cell);
  if (isBlankStored(stored) || typeof entered === "number") return null;
  return `${name} holds ${typeof entered === "string" ? "text" : "a value that is not a number"}, not a number`;
}

/** The sheets with one cell's value replaced by `x`, every other sheet and row shared. */
function withValue(sheets: SheetData[], cell: NamedCell, x: SpreadsheetCellValue): SheetData[] {
  return sheets.map((sheet, index) => {
    if (index !== cell.sheet) return sheet;
    const data = Array.from({ length: Math.max(sheet.data.length, cell.row + 1) }, (_, row) => sheet.data[row] ?? []);
    const row = Array.from({ length: Math.max(data[cell.row]?.length ?? 0, cell.col + 1) }, (_, col) => data[cell.row]?.[col] ?? { v: "" });
    row[cell.col] = withCellValue(row[cell.col], x);
    data[cell.row] = row;
    return { ...sheet, data };
  });
}

/** The sheets with each cell's value replaced, in order. */
const withValues = (sheets: SheetData[], values: CellValue[]): SheetData[] =>
  values.reduce((written, { cell, value }) => withValue(written, cell, value), sheets);

/** Each cell's calculated value once `values` are written: each sheet holding one is calculated once. */
export function valuesAfter(workbook: Workbook, values: CellValue[], cells: NamedCell[]): unknown[] {
  const sheets = withValues(workbook.engineSheets, values);
  const sheetIndexes = [...new Set(cells.map((cell) => cell.sheet))];
  const calculated = calculateWith(workbook.functions, () =>
    sheetIndexes.map((index) => {
      const sheet = sheets[index];
      return sheet ? calculateSheet(sheet, sheets, { skipFormatting: true }).data : [];
    }),
  );
  return cells.map((cell) => calculated[sheetIndexes.indexOf(cell.sheet)]?.[cell.row]?.[cell.col]);
}

/** What a reply runs of one kind of what-if request: at most `limit`, and what to call the rest. */
export interface RequestBound {
  limit: number;
  /** The requests' name in the line counting those not run, e.g. "goal seek(s)". */
  noun: string;
}

/** Each request answered against the workbook calculated once, at most `bound.limit` of them; a line counts the rest. */
export function answeredRequests<T>(
  sheets: SpreadsheetSheet[],
  requests: T[],
  functions: CustomFunctionSet,
  bound: RequestBound,
  answer: (workbook: Workbook, request: T) => string,
): string[] {
  if (requests.length === 0) return [];
  const workbook = calculatedWorkbook(sheets, functions);
  const answered = requests.slice(0, bound.limit).map((request) => answer(workbook, request));
  const more = requests.length - bound.limit;
  return more > 0 ? [...answered, `${more} more ${bound.noun} not run: at most ${bound.limit} a reply.`] : answered;
}

/** The text a reply carries about the answers under `heading`, or "" when none were asked for. */
export const requestsNote = (heading: string, lines: string[]): string =>
  lines.length === 0 ? "" : `\n${heading}:\n${lines.map((line) => `- ${line}`).join("\n")}`;
