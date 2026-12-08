// Every formula of a workbook rewritten by one rule, the rest of each cell (format, style) kept: what a
// structural edit (rows or columns inserted or deleted, a sheet renamed or deleted) does to formulas. Pure.

import { formulaIn } from "./workbookCells";
import type { SpreadsheetSheet, StorableCell } from "./types";

/** A formula rewritten, given the name of the sheet it is on. */
export type FormulaRewrite = (formula: string, sheet: string) => string;

/** A cell with its formula rewritten; any other cell, or a formula the rule leaves alone, as it is. */
function rewrittenCell(cell: StorableCell, sheet: string, rewrite: FormulaRewrite): StorableCell {
  const formula = formulaIn(cell);
  if (formula === null) return cell;
  const rewritten = rewrite(formula, sheet);
  if (rewritten === formula) return cell;
  return typeof cell === "object" && cell !== null ? { ...cell, v: rewritten } : rewritten;
}

/** `sheets` with every formula on every sheet rewritten by `rewrite`. */
export function withFormulasRewritten(sheets: readonly SpreadsheetSheet[], rewrite: FormulaRewrite): SpreadsheetSheet[] {
  return sheets.map((sheet) => ({ ...sheet, data: sheet.data.map((cells) => cells.map((cell) => rewrittenCell(cell, sheet.name, rewrite))) }));
}
