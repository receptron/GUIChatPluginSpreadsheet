// Why a cell has its value, for the agent that built the workbook: the value, the formula, what the
// formula reads and what its parts come to. A workbook holds formulas, not results, so an agent has
// no other way to see why `=VLOOKUP(A2,…)` is #N/A when A2 holds "Widget " with a trailing space.

import { calculateSheet, normalizeData, type SheetData } from "../engine";
import { isSpreadsheetErrorValue } from "../engine/spreadsheet-errors";
import { calculateWith, NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "../engine/customFunctions";
import { parseRange } from "./rangeValues";
import { EXCEL_SHEET, referencedAreas, type CellArea } from "./errorOrigins";
import { formulaParts } from "./formulaParts";
import { partValues } from "./partValues";
import { areaName, cellName, cut, firstValues, kindCounts, kindOf, tableText, valueText } from "./explainText";
import type { SpreadsheetSheet } from "./types";

/** How many cells one reply explains; the rest are counted. */
export const EXPLAIN_CELLS = 5;
/** How many of a formula's references, and of its parts, one explanation names. */
export const EXPLAIN_READS = 8;
export const EXPLAIN_PARTS = 6;
/** A range's cells are counted up to this many, so a reply costs no more for a whole column of a long sheet. */
export const EXPLAIN_RANGE_COUNTED = 10_000;

interface Workbook {
  sheets: SpreadsheetSheet[];
  engineSheets: SheetData[];
  /** Each sheet's calculated values, errors as error values. */
  calculated: unknown[][][];
  functions: CustomFunctionSet;
}

/** What is written in a cell: its `v`, or the cell itself when it is written as a bare value. */
const storedValue = (cell: unknown): unknown => {
  if (typeof cell !== "object" || cell === null) return cell;
  return "v" in cell ? cell.v : undefined;
};
const isBlankStored = (cell: unknown): boolean => {
  const value = storedValue(cell);
  return value === undefined || value === null || value === "";
};
const formulaIn = (cell: unknown): string | null => {
  const value = storedValue(cell);
  return typeof value === "string" && value.startsWith("=") ? value : null;
};

const calculatedAt = (workbook: Workbook, sheet: number, row: number, col: number): unknown => workbook.calculated[sheet]?.[row]?.[col];

/** Whether a calculated value is something: a number, a logical, an error, or text that is not empty. */
const isSomething = (value: unknown): boolean =>
  typeof value === "number" || typeof value === "boolean" || isSpreadsheetErrorValue(value) || (typeof value === "string" && value !== "");

/** Nothing written there and nothing spilled into it. */
const isBlankAt = (workbook: Workbook, sheet: number, row: number, col: number): boolean =>
  isBlankStored(workbook.sheets[sheet]?.data[row]?.[col]) && !isSomething(calculatedAt(workbook, sheet, row, col));

const sheetIndex = (workbook: Workbook, name: string): number => workbook.sheets.findIndex((sheet) => sheet.name === name);

/** One cell as a formula reads it: `A2 = "Widget "`, `B2 = 10, from =A2*2`, `A9 is blank`. */
function cellRead(workbook: Workbook, sheet: number, row: number, col: number, ownSheet: string): string {
  const name = cellName(workbook.sheets[sheet]?.name ?? "", row, col, ownSheet);
  if (isBlankAt(workbook, sheet, row, col)) return `${name} is blank`;
  const value = valueText(calculatedAt(workbook, sheet, row, col));
  const formula = formulaIn(workbook.sheets[sheet]?.data[row]?.[col]);
  return formula === null ? `${name} = ${value}` : `${name} = ${value}, from ${cut(formula)}`;
}

/** A whole column or row (`A:A`, `2:2`) cut to the cells its sheet's calculation reaches, spilled
 *  tables included; any other area stays as written, blank cells and all. */
function clippedArea(workbook: Workbook, sheet: number, area: CellArea): CellArea {
  const rows = workbook.calculated[sheet] ?? [];
  const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
  const bottom = area.bottom === EXCEL_SHEET.rows - 1 ? Math.max(rows.length - 1, area.top) : area.bottom;
  const right = area.right === EXCEL_SHEET.columns - 1 ? Math.max(width - 1, area.left) : area.right;
  return { ...area, bottom, right };
}

const cellCount = (area: CellArea): number => (area.bottom - area.top + 1) * (area.right - area.left + 1);

/** The first EXPLAIN_RANGE_COUNTED places of an area, along each row and then down. */
function placesOf(area: CellArea): { row: number; col: number }[] {
  const width = area.right - area.left + 1;
  return Array.from({ length: Math.min(cellCount(area), EXPLAIN_RANGE_COUNTED) }, (_, index) => ({
    row: area.top + Math.floor(index / width),
    col: area.left + (index % width),
  }));
}

/** A range as a formula reads it: its size, its kinds of cells, its first error and its first values. */
function rangeRead(workbook: Workbook, sheet: number, area: CellArea, ownSheet: string): string {
  const places = placesOf(area);
  const valueAt = ({ row, col }: { row: number; col: number }): unknown => calculatedAt(workbook, sheet, row, col) ?? "";
  const kinds = places.map((place) => kindOf(valueAt(place), isBlankAt(workbook, sheet, place.row, place.col)));
  const firstError = places.find((_, index) => kinds[index] === "error");
  const errorNote = firstError
    ? `, the first error ${valueText(valueAt(firstError))} at ${cellName(area.sheet, firstError.row, firstError.col, ownSheet)}`
    : "";
  const filled = places.filter((_, index) => kinds[index] !== "blank").map(valueAt);
  const counted = places.length < cellCount(area) ? `; only the first ${places.length} looked at, the rest unchecked` : "";
  return `${areaName(area, ownSheet)} (${cellCount(area)} cells${counted}: ${kindCounts(kinds)}${errorNote}): ${filled.length === 0 ? "nothing" : firstValues(filled)}`;
}

function areaRead(workbook: Workbook, area: CellArea, ownSheet: string): string {
  const sheet = sheetIndex(workbook, area.sheet);
  if (sheet < 0) return `${areaName(area, ownSheet)}: the workbook has no sheet named "${area.sheet}"`;
  const clipped = clippedArea(workbook, sheet, area);
  const single = clipped.top === clipped.bottom && clipped.left === clipped.right;
  return single ? cellRead(workbook, sheet, clipped.top, clipped.left, ownSheet) : rangeRead(workbook, sheet, clipped, ownSheet);
}

/** What the formula names, each area once, at most EXPLAIN_READS of them. */
function readsOf(workbook: Workbook, formula: string, ownSheet: string): string {
  const seen = new Set<string>();
  const areas = referencedAreas(formula, ownSheet).filter((area) => {
    const key = JSON.stringify(area);
    return seen.has(key) ? false : Boolean(seen.add(key));
  });
  const reads = areas.slice(0, EXPLAIN_READS).map((area) => areaRead(workbook, area, ownSheet));
  const more = areas.length > EXPLAIN_READS ? `; and ${areas.length - EXPLAIN_READS} more` : "";
  return reads.length === 0 ? "" : ` It reads ${reads.join("; ")}${more}.`;
}

function partsOf(workbook: Workbook, sheet: number, row: number, col: number, formula: string): string {
  const parts = formulaParts(formula).slice(0, EXPLAIN_PARTS);
  if (parts.length === 0) return "";
  const values = partValues(workbook.engineSheets, sheet, { row, col }, parts, workbook.functions);
  const described = parts.map((part, index) => {
    const value = values[index];
    return `${cut(part)} = ${Array.isArray(value) ? tableText(value) : valueText(value)}`;
  });
  return ` Its parts: ${described.join("; ")}.`;
}

/** A cell holding no formula: blank, a value written there, or a value a formula's table spilled into it. */
function valueCellText(
  workbook: Workbook,
  sheet: number,
  { startRow: row, startCol: col }: { startRow: number; startCol: number },
  name: string,
  value: string,
): string {
  if (isBlankAt(workbook, sheet, row, col)) return `${name} is blank.`;
  const spilled = isBlankStored(workbook.sheets[sheet]?.data[row]?.[col]);
  return spilled ? `${name} = ${value}, part of a table a formula above or to the left spilled.` : `${name} = ${value}, a value, not a formula.`;
}

/** One cell explained, named as the agent wrote it. */
function explainOne(workbook: Workbook, written: string): string {
  const place = parseRange(written.trim());
  const single = place !== null && place.startRow === place.endRow && place.startCol === place.endCol;
  if (!place || !single) return `"${cut(written)}" is not one cell such as Summary!B4.`;
  const sheet = place.sheetName === null ? 0 : sheetIndex(workbook, place.sheetName);
  const ownSheet = workbook.sheets[sheet]?.name;
  if (sheet < 0 || ownSheet === undefined) return `${cut(written)}: the workbook has no sheet named "${place.sheetName ?? ""}".`;
  const { startRow: row, startCol: col } = place;
  const name = cellName(ownSheet, row, col, "");
  const formula = formulaIn(workbook.sheets[sheet]?.data[row]?.[col]);
  const value = valueText(calculatedAt(workbook, sheet, row, col));
  if (formula === null) return valueCellText(workbook, sheet, place, name, value);
  return `${name} = ${value}, from ${cut(formula)}.${readsOf(workbook, formula, ownSheet)}${partsOf(workbook, sheet, row, col, formula)}`;
}

/** The workbook calculated once, before display formatting, where an error is an error value. */
function calculatedWorkbook(sheets: SpreadsheetSheet[], functions: CustomFunctionSet): Workbook {
  const engineSheets: SheetData[] = sheets.map((sheet) => ({ name: sheet.name, data: normalizeData(sheet.data) }));
  const calculated = calculateWith(functions, () => engineSheets.map((sheet) => calculateSheet(sheet, engineSheets, { skipFormatting: true }).data));
  return { sheets, engineSheets, calculated, functions };
}

/** Each cell asked about explained, at most EXPLAIN_CELLS of them. */
export function explainCells(sheets: SpreadsheetSheet[], cells: string[], functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS): string[] {
  if (cells.length === 0) return [];
  const workbook = calculatedWorkbook(sheets, functions);
  const explained = cells.slice(0, EXPLAIN_CELLS).map((cell) => explainOne(workbook, cell));
  const more = cells.length - EXPLAIN_CELLS;
  return more > 0 ? [...explained, `${more} more cell(s) not explained: at most ${EXPLAIN_CELLS} a reply.`] : explained;
}

/** The text a reply carries about them, or "" when none were asked about. */
export function explainCellsNote(explanations: string[]): string {
  return explanations.length === 0 ? "" : `\nThe cells asked about:\n${explanations.map((line) => `- ${line}`).join("\n")}`;
}
