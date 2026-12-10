// A workbook calculated once, and its cells as written and as calculated: what an explanation of a
// cell and the list of cells that read one both look at.

import { calculateSheet, type SheetData } from "../engine";
import type { SpillArea } from "../engine/spillAreas";
import { sheetNameScope } from "../engine/definedNameScope";
import { withDefinedNames } from "../engine/definedNameExpansion";
import { isSpreadsheetErrorValue } from "../engine/spreadsheet-errors";
import { calculateWith, type CustomFunctionSet } from "../engine/customFunctions";
import { parseRange } from "./rangeValues";
import { EXCEL_SHEET } from "./errorOrigins";
import { cut } from "./explainText";
import { sheetIndexMatching } from "../engine/sheetNames";
import { filteredEngineSheetsOf } from "./filteredEngineSheets";
import type { SpreadsheetSheet } from "./types";
import { tableSetOf } from "../engine/tables";
import { storedValue as storedCellValue } from "../engine/bareCells";
import { withStructuredReferences } from "../engine/structuredReferences";
import { withNamesAndTablesWritten } from "../engine/namesAndTablesWritten";

export interface Workbook {
  sheets: SpreadsheetSheet[];
  engineSheets: SheetData[];
  /** Each sheet's calculated values, errors as error values. */
  calculated: unknown[][][];
  /** Each sheet's spilled tables, as the calculation recorded them. */
  spills: SpillArea[][];
  functions: CustomFunctionSet;
  /** A formula of sheet `sheet` (its `=` kept) with the defined names it uses written in, as the engine reads it. */
  namesWritten: (sheet: number, formula: string) => string;
  /** The formula of the cell at `row`, `col` of sheet `sheet` (its `=` kept) with its defined names and structured
   *  references written out, as the engine reads it. */
  formulaWritten: (sheet: number, row: number, col: number, formula: string) => string;
}

/** What is written in a cell: its `v`, or the cell itself when it is written as a bare value. */
export const storedValue = storedCellValue;
export const isBlankStored = (cell: unknown): boolean => {
  const value = storedValue(cell);
  return value === undefined || value === null || value === "";
};
export const formulaIn = (cell: unknown): string | null => {
  const value = storedValue(cell);
  return typeof value === "string" && value.startsWith("=") ? value : null;
};

export const calculatedAt = (workbook: Workbook, sheet: number, row: number, col: number): unknown => workbook.calculated[sheet]?.[row]?.[col];

/** A cell's value as it was entered, as formulas read it: `"1,200"` is 1200 and `"007"` text. */
export const enteredAt = (workbook: Workbook, cell: NamedCell): unknown => calculatedAt(workbook, cell.sheet, cell.row, cell.col);

/** Whether a calculated value is something: a number, a logical, an error, or text that is not empty. */
const isSomething = (value: unknown): boolean =>
  typeof value === "number" || typeof value === "boolean" || isSpreadsheetErrorValue(value) || (typeof value === "string" && value !== "");

/** Nothing written there and nothing spilled into it. */
export const isBlankAt = (workbook: Workbook, sheet: number, row: number, col: number): boolean =>
  isBlankStored(workbook.sheets[sheet]?.data[row]?.[col]) && !isSomething(calculatedAt(workbook, sheet, row, col));

export const sheetIndex = (workbook: Workbook, name: string): number =>
  sheetIndexMatching(
    workbook.sheets.map((sheet) => sheet.name),
    name,
  );

/** How a formula of each sheet of `engineSheets` is written with the defined names it uses written in. */
export function namesWriter(engineSheets: SheetData[]): Workbook["namesWritten"] {
  const scopes = engineSheets.map((sheet) => sheetNameScope(engineSheets, sheet.name));
  return (sheet, formula) => {
    const scope = scopes[sheet] ?? null;
    return scope === null ? formula : `=${withDefinedNames(formula.slice(1), scope)}`;
  };
}

/** The workbook calculated once, before display formatting, where an error is an error value. */
export function calculatedWorkbook(sheets: SpreadsheetSheet[], functions: CustomFunctionSet): Workbook {
  const engineSheets: SheetData[] = filteredEngineSheetsOf(sheets, functions);
  const results = calculateWith(functions, () => engineSheets.map((sheet) => calculateSheet(sheet, engineSheets, { skipFormatting: true })));
  const calculated = results.map((result) => result.data);
  const spills = results.map((result) => result.spills ?? []);
  return { sheets, engineSheets, calculated, spills, functions, namesWritten: namesWriter(engineSheets), formulaWritten: formulaWriter(engineSheets) };
}

/** How a formula of `engineSheets` is written with its defined names and structured references resolved where it stands. */
function formulaWriter(engineSheets: SheetData[]): Workbook["formulaWritten"] {
  const { tables } = tableSetOf(engineSheets);
  const writeNames = namesWriter(engineSheets);
  return (sheet, row, col, formula) => {
    const name = engineSheets[sheet]?.name;
    if (name === undefined) return formula;
    const names = (text: string): string => writeNames(sheet, `=${text}`).slice(1);
    const structured = (text: string): string => withStructuredReferences(text, tables, { sheet: name, row, col });
    return `=${withNamesAndTablesWritten(formula.slice(1), names, structured)}`;
  };
}

/** A cell an agent named, found in the workbook. */
export interface NamedCell {
  sheet: number;
  row: number;
  col: number;
  ownSheet: string;
}

/** Excel's rows and columns, as the reply names them. */
const EXCEL_SHEET_TEXT = `Excel's rows run 1 to ${EXCEL_SHEET.rows} and its columns A to XFD`;

/** Whether a zero-based place is one of Excel's cells. */
const isOnExcelSheet = (row: number, col: number): boolean => row >= 0 && col >= 0 && row < EXCEL_SHEET.rows && col < EXCEL_SHEET.columns;

/** The cell `written` names (`Summary!B4`, or `B4` on the first sheet), or the sentence saying why there is none. */
export function locateCell(workbook: Workbook, written: string): NamedCell | string {
  const place = parseRange(written.trim());
  const single = place !== null && place.startRow === place.endRow && place.startCol === place.endCol;
  if (!place || !single) return `"${cut(written)}" is not one cell such as Summary!B4.`;
  if (!isOnExcelSheet(place.startRow, place.startCol)) return `"${cut(written)}" is not a cell: ${EXCEL_SHEET_TEXT}.`;
  const sheet = place.sheetName === null ? 0 : sheetIndex(workbook, place.sheetName);
  const ownSheet = workbook.sheets[sheet]?.name;
  if (sheet < 0 || ownSheet === undefined) return `${cut(written)}: the workbook has no sheet named "${cut(place.sheetName ?? "")}".`;
  return { sheet, row: place.startRow, col: place.startCol, ownSheet };
}
