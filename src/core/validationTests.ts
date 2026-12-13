// Whether cells pass their data validation rule, answered by the engine: the rule's formula
// (validationFormula.ts) moved to each cell as Excel moves it, on a sheet of its own (ruleTests.ts).

import { indexToColumn } from "agentcalc/internal/parser";
import type { SheetData, SpreadsheetCell } from "agentcalc/internal/types";
import type { DataValidation } from "./dataValidation";
import { cellsOf } from "./conditionalLooks";
import { formulaSheet, holdsAnswer, type RuleSheets, type SheetCalculation } from "./ruleTests";
import { validationFormula } from "./validationFormula";

export interface BrokenCell {
  row: number;
  col: number;
  /** The index of the rule it breaks. */
  rule: number;
}

const formulaOf = (rule: DataValidation): string => validationFormula(rule, `${indexToColumn(rule.area.left)}${rule.area.top + 1}`);

/** Whether `rule` lets in the value at each of `cells`, in their order. */
function answers(
  rule: DataValidation,
  index: number,
  cells: readonly { row: number; col: number }[],
  from: RuleSheets,
  calculate: SheetCalculation,
): boolean[] {
  if (cells.length === 0) return [];
  const sheet = formulaSheet(formulaOf(rule), rule.area, cells, from, index);
  const values = calculate(sheet, [...from.sheets, sheet]);
  return cells.map(({ row, col }) => holdsAnswer(values[row]?.[col]));
}

/** Every cell within the sheet's extent whose value breaks the rule that applies to it, rule by rule. */
export function brokenCells(validations: readonly DataValidation[], from: RuleSheets, calculate: SheetCalculation): BrokenCell[] {
  return validations.flatMap((rule, index) => {
    const cells = cellsOf(rule.area, from.extent);
    const passes = answers(rule, index, cells, from, calculate);
    return cells.filter((_, at) => passes[at] === false).map(({ row, col }) => ({ row, col, rule: index }));
  });
}

/** `sheets` with the cell at `row`, `col` of the sheet named `sheetName` replaced by `cell`. */
export function withCell(sheets: readonly SheetData[], sheetName: string, row: number, col: number, cell: SpreadsheetCell): SheetData[] {
  return sheets.map((sheet) => {
    if (sheet.name !== sheetName) return sheet;
    const data = Array.from({ length: Math.max(sheet.data.length, row + 1) }, (_, at) => [...(sheet.data[at] ?? [])]);
    const target = data[row] ?? [];
    Array.from({ length: Math.max(0, col - target.length) }).forEach(() => target.push({ v: "" }));
    target[col] = cell;
    return { ...sheet, data };
  });
}

/** Whether `rule` lets in `cell` written at `row`, `col` of `from`'s sheet, read with the rest of the workbook as it is. */
export function acceptsCell(
  rule: DataValidation,
  place: { row: number; col: number },
  cell: SpreadsheetCell,
  from: RuleSheets,
  calculate: SheetCalculation,
): boolean {
  const sheets = withCell(from.sheets, from.sheetName, place.row, place.col, cell);
  return answers(rule, 0, [place], { ...from, sheets }, calculate)[0] === true;
}
