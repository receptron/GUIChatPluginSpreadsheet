// Every formula of a workbook rewritten by one rule, the rest of each cell (format, style) kept, and each defined name's
// definition written as a formula with it: what a structural edit (rows or columns inserted or deleted, a sheet renamed or deleted) does to formulas. Pure.

import { isDefinedNameSpec, isFormulaDefinition } from "agentcalc/internal/definedNames";
import type { DefinedNameSpec } from "agentcalc/internal/types";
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

/** A definition written as a formula rewritten as one on `sheet`, the sheet holding it; a constant as it is. */
function rewrittenDefinition(spec: DefinedNameSpec, sheet: string, rewrite: FormulaRewrite): DefinedNameSpec {
  if (!isFormulaDefinition(spec.refersTo)) return spec;
  const refersTo = rewrite(spec.refersTo, sheet);
  return refersTo === spec.refersTo ? spec : { ...spec, refersTo };
}

/** `sheet` with its names' definitions rewritten; a stored entry that is no name is kept as written. */
function withNamesRewritten(sheet: SpreadsheetSheet, rewrite: FormulaRewrite): SpreadsheetSheet {
  if (!Array.isArray(sheet.names)) return sheet;
  return { ...sheet, names: sheet.names.map((entry) => (isDefinedNameSpec(entry) ? rewrittenDefinition(entry, sheet.name, rewrite) : entry)) };
}

/** `sheets` with every formula and every name's definition on every sheet rewritten by `rewrite`. */
export function withFormulasRewritten(sheets: readonly SpreadsheetSheet[], rewrite: FormulaRewrite): SpreadsheetSheet[] {
  return sheets.map((sheet) =>
    withNamesRewritten({ ...sheet, data: sheet.data.map((cells) => cells.map((cell) => rewrittenCell(cell, sheet.name, rewrite))) }, rewrite),
  );
}
