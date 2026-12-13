// What a formula answers, calculated in the small sheets the engine tests build around it.

import assert from "node:assert/strict";
import { SpreadsheetEngine, type SheetData } from "agentcalc/internal/index";
import type { CellValue, StoredCellValue } from "agentcalc/internal/types";
import { cellAt } from "./cellAccess.ts";

/** What `formula` answers alone in A1. */
const formulaValue = (formula: string): CellValue =>
  cellAt(new SpreadsheetEngine().calculate({ name: "S", data: [[{ v: formula }]] } satisfies SheetData).data, 0, 0);

/** Each formula, alone in A1, answers its expected value. */
export const expectAll = (cases: readonly (readonly [string, unknown])[]): void =>
  cases.forEach(([formula, expected]) => assert.equal(formulaValue(formula), expected, formula));

/** What `formula` answers in column A of the row after `rows`. */
export function valueBelow(rows: readonly (readonly StoredCellValue[])[], formula: string): CellValue {
  const data = rows.map((row) => row.map((value) => ({ v: value })));
  data.push([{ v: formula }]);
  return cellAt(new SpreadsheetEngine().calculate({ name: "S", data }).data, data.length - 1, 0);
}

/** What `formula`, written beside `rows` (a column apart, in the first row), spills. */
export function spilledBeside(formula: string, rows: readonly (readonly StoredCellValue[])[]): CellValue[][] {
  const width = rows[0]?.length ?? 0;
  const data = rows.map((row, r) => [...row, "", r === 0 ? formula : ""].map((v) => ({ v })));
  const [sheet] = new SpreadsheetEngine().calculateWorkbook([{ name: "S", data }]);
  return (sheet?.data ?? []).map((row) => row.slice(width + 1)).filter((row) => row.some((cell) => cell !== ""));
}
