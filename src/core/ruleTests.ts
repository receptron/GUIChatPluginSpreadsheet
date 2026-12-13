// Whether the formula a conditional format tests holds at each cell of its range, answered by the engine
// itself: each rule gets a sheet of its own holding the rule's formula at every cell of the range, moved
// there as Excel moves it (ruleFormula.ts), so ROW() and COLUMN() read where the cell is. Every reference
// in the moved formula names the rule's sheet, so it reads that sheet's cells from the rule's sheet.
// A formula holds where it answers TRUE or a number other than zero, as Excel takes a rule's answer;
// text, FALSE, zero, a blank and an error leave the cell alone.

import { indexToColumn } from "agentcalc/internal/parser";
import type { SheetData, SpreadsheetCell } from "agentcalc/internal/types";
import type { ConditionalFormat } from "./conditionalFormat";
import { cellsOf, type SheetExtent } from "./conditionalLooks";
import { movedFormula, ruleFormulaOf } from "./ruleFormula";

/** The engine's values for `sheet`, calculated among `sheets`, before display formatting. */
export type SheetCalculation = (sheet: SheetData, sheets: SheetData[]) => readonly (readonly unknown[])[];

export interface RuleSheets {
  /** The sheet the rules are on, among `sheets`. */
  sheetName: string;
  sheets: SheetData[];
  extent: SheetExtent;
}

const BLANK: SpreadsheetCell = { v: "" };
const SCRATCH_NAME = "ConditionalFormatRule";

export const holdsAnswer = (value: unknown): boolean => value === true || (typeof value === "number" && Number.isFinite(value) && value !== 0);

/** A sheet name none of `sheets` has. */
function freeName(sheets: readonly SheetData[], index: number): string {
  const taken = new Set(sheets.map((sheet) => sheet.name.toLowerCase()));
  const tries = Array.from({ length: sheets.length + 1 }, (_, attempt) => `${SCRATCH_NAME}${index}_${attempt}`);
  return tries.find((name) => !taken.has(name.toLowerCase())) ?? `${SCRATCH_NAME}${index}`;
}

/** A sheet named apart from `from`'s holding `formula`, written for `origin`, moved to each of `cells` (row by row). */
export function formulaSheet(
  formula: string,
  origin: { top: number; left: number },
  cells: readonly { row: number; col: number }[],
  from: RuleSheets,
  index: number,
): SheetData {
  const { top, left } = origin;
  const data = Array.from({ length: (cells.at(-1)?.row ?? top) + 1 }, (): SpreadsheetCell[] => []);
  cells.forEach(({ row, col }) => {
    const rowCells = data[row] ?? [];
    Array.from({ length: col - rowCells.length }).forEach(() => rowCells.push(BLANK));
    rowCells[col] = { v: movedFormula(formula, { rows: row - top, cols: col - left }, from.sheetName) };
  });
  return { name: freeName(from.sheets, index), data, ...dateOrderOf(from) };
}

/** The workbook's own date order, as the sheet the rules are on carries it, so a rule's formula reads dates as its sheet does. */
function dateOrderOf({ sheets, sheetName }: RuleSheets): Pick<SheetData, "preferDDMMYYYY" | "monthFirstDates"> {
  const own = sheets.find((sheet) => sheet.name === sheetName);
  const dayFirst = own?.preferDDMMYYYY === undefined ? {} : { preferDDMMYYYY: own.preferDDMMYYYY };
  const monthFirst = own?.monthFirstDates === undefined ? {} : { monthFirstDates: own.monthFirstDates };
  return { ...dayFirst, ...monthFirst };
}

/** The sheet holding rule `format`'s formula moved to every cell of its range; null for a rule with no formula. */
function ruleSheet(format: ConditionalFormat, index: number, from: RuleSheets): SheetData | null {
  const { top, left } = format.area;
  const formula = ruleFormulaOf(format, `${indexToColumn(left)}${top + 1}`);
  const cells = cellsOf(format.area, from.extent);
  if (formula === null || cells.length === 0) return null;
  return formulaSheet(formula, format.area, cells, from, index);
}

/** Each rule's answers by rule index, `holds(rule, row, col)` asking whether rule `rule` holds there. */
export function ruleTests(
  formats: readonly ConditionalFormat[],
  from: RuleSheets,
  calculate: SheetCalculation,
): (rule: number, row: number, col: number) => boolean {
  const answers = formats.map((format, index) => {
    const sheet = ruleSheet(format, index, from);
    return sheet === null ? [] : calculate(sheet, [...from.sheets, sheet]);
  });
  return (rule, row, col) => holdsAnswer(answers[rule]?.[row]?.[col]);
}
